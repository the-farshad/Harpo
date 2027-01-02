// Content script. On the AI sites listed in manifest.json, and on the sites
// added on the options page, it masks pasted text before the page sees it.
// On any site it handles the paste-masked and copy-restored commands sent by
// background.js. The placeholder mapping lives only in this script's memory,
// which page scripts cannot read, and is lost when the tab reloads or closes.
(() => {
  if (globalThis.harpoLoaded) return; // background.js may inject this file again
  globalThis.harpoLoaded = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const { MaskSession, findSensitive, DEFAULT_SETTINGS, hostMatches } = globalThis.Harpo;
  const session = new MaskSession();
  const TEXT_INPUTS = new Set(['text', 'search', 'url']);
  const MAX_UNDOABLE_LINES = 200;
  let settings = DEFAULT_SETTINGS;
  let armed = false; // the clipboard could not be read, so mask the next paste

  api.storage.local.get(DEFAULT_SETTINGS).then((items) => {
    settings = items;
  });
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    settings = { ...settings };
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (key in DEFAULT_SETTINGS) settings[key] = newValue ?? DEFAULT_SETTINGS[key];
    }
  });

  // The built-in AI site this page belongs to, if any.
  const builtInSite = api.runtime
    .getManifest()
    .content_scripts.flatMap((script) => script.matches)
    .find((pattern) => hostMatches(location.hostname, pattern));

  // A built-in site turned off on the options page stays off, even when
  // masking on all websites is on.
  function autoMaskHere() {
    if (builtInSite) return !settings.disabledSites.includes(builtInSite);
    return settings.allSites || settings.extraSites.some((pattern) => hostMatches(location.hostname, pattern));
  }

  // Registered at document_start on window in the capture phase, so it runs
  // before any paste listener the page adds and can hide the original text.
  window.addEventListener(
    'paste',
    (event) => {
      if (!event.isTrusted || !(armed || autoMaskHere())) return;
      const target = editableTarget(event.composedPath()[0], armed);
      if (!target) return;
      armed = false;
      const plain = event.clipboardData.getData('text/plain');
      const html = event.clipboardData.getData('text/html');
      if (!plain || findSensitive(`${plain}\n${html}`, settings.customTerms, settings.categories).length === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      pasteMasked(target, plain);
    },
    true,
  );

  // With "restore on copy" turned on, a normal copy of text that holds this
  // tab's placeholders puts the original values on the clipboard. Like the
  // paste listener, it runs first, so page scripts never see them.
  window.addEventListener(
    'copy',
    (event) => {
      if (!event.isTrusted || !settings.restoreOnCopy) return;
      const selected = selectedText();
      const restored = session.restore(selected);
      if (restored === selected) return;
      event.clipboardData.setData('text/plain', restored);
      event.preventDefault();
      event.stopImmediatePropagation();
      notify('Harpo copied the selection with the original values.');
    },
    true,
  );

  // Copy buttons, such as the one under each ChatGPT reply, write to the
  // clipboard directly, without a copy event. After a click on one in a tab
  // that has placeholders, Harpo checks the clipboard a few times while the
  // page writes it, and puts the original values back. Checking more than
  // once covers pages that write before the first check and after it.
  const COPY_BUTTON_CHECKS_MS = [50, 200, 500];
  window.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted || !settings.restoreOnCopy || session.entries().length === 0) return;
      if (isCopyButton(event.composedPath()[0])) restoreClipboardAfterCopyButton();
    },
    true,
  );

  // A button whose label, tooltip, test ID, or icon name mentions copying,
  // for example aria-label="Copy", data-testid="copy-turn-action-button", or
  // Material's "content_copy" icon.
  function isCopyButton(node) {
    const element = node instanceof Element ? node : node?.parentElement;
    const button = element?.closest('button, [role="button"]');
    if (!button) return false;
    const label = [
      button.getAttribute('aria-label'),
      button.getAttribute('title'),
      button.dataset.testid,
      button.textContent.length <= 40 ? button.textContent : '',
    ].join(' ');
    return /copy/i.test(label);
  }

  async function restoreClipboardAfterCopyButton() {
    let restoredOnce = false;
    for (const wait of COPY_BUTTON_CHECKS_MS) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      let text;
      try {
        text = await navigator.clipboard.readText();
      } catch {
        return; // Safari has no clipboardRead permission
      }
      const restored = session.restore(text);
      if (restored === text) continue;
      try {
        await navigator.clipboard.writeText(restored);
      } catch {
        return;
      }
      if (!restoredOnce) notify('Harpo put the original values back in the copied text.');
      restoredOnce = true;
    }
  }

  // getSelection() does not include text selected inside a textarea or
  // input, so a non-empty selection in the focused field comes first.
  function selectedText() {
    const element = document.activeElement;
    const inField =
      element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement
        ? element.value.slice(element.selectionStart ?? 0, element.selectionEnd ?? 0)
        : '';
    return inField || String(window.getSelection() ?? '');
  }

  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'paste-masked') pasteClipboard();
    else if (message.type === 'copy-restored') copyRestored();
    else if (message.type === 'clear-mapping') session.clear();
    sendResponse(message.type === 'get-mapping' ? session.entries() : true);
  });

  // Chat boxes are textareas or rich editors (contenteditable). Single-line
  // inputs, such as login fields, are only masked on explicit request.
  function editableTarget(node, includeInputs) {
    const element = node instanceof Element ? node : node?.parentElement;
    if (!element) return null;
    if (element.isContentEditable || element instanceof HTMLTextAreaElement) return element;
    if (includeInputs && element instanceof HTMLInputElement && TEXT_INPUTS.has(element.type)) return element;
    return null;
  }

  function pasteMasked(target, text) {
    const { text: masked, findings } = session.mask(text, settings.customTerms, settings.categories);
    insertText(target, masked);
    if (findings.length) notify(summarize(findings));
  }

  function summarize(findings) {
    const counts = new Map();
    for (const { type } of findings) counts.set(type, (counts.get(type) ?? 0) + 1);
    return `Harpo masked ${[...counts].map(([type, count]) => `${count} ${type}`).join(', ')}.`;
  }

  // Rich editors (ProseMirror, Quill, Lexical) read pastes from the event,
  // so give them a synthetic paste holding only the masked text. Textareas,
  // inputs, and editors that ignore the event get it via insertText, which
  // keeps the paste in the undo history. In Chrome, insertText into a
  // textarea slows down quadratically with the line count (about 50 ms at
  // 200 lines, 2.6 s at 2,000), so longer text is set directly instead.
  function insertText(target, text) {
    if (target.isContentEditable) {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', text);
      // Firefox ignores `clipboardData` here and reads `dataType` and `data`.
      const paste = new ClipboardEvent('paste', {
        clipboardData,
        dataType: 'text/plain',
        data: text,
        bubbles: true,
        cancelable: true,
      });
      if (!target.dispatchEvent(paste)) return;
    }
    target.focus();
    const tooLongForUndo = target.setRangeText && text.split('\n').length > MAX_UNDOABLE_LINES;
    if (!tooLongForUndo && document.execCommand('insertText', false, text)) return;
    if (target.setRangeText) {
      target.setRangeText(text, target.selectionStart, target.selectionEnd, 'end');
      target.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text }));
    }
  }

  async function pasteClipboard() {
    const target = editableTarget(document.activeElement, true);
    if (!target) return notify('Harpo: click into a text field first.');
    let text;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Safari has no clipboardRead permission; a real paste still works.
      armed = true;
      return notify('Harpo: paste now (Ctrl+V or ⌘V) and the text will be masked.');
    }
    if (text) pasteMasked(target, text);
  }

  async function copyRestored() {
    const selected = selectedText();
    if (!selected) return notify('Harpo: select some text first.');
    const restored = session.restore(selected);
    try {
      await navigator.clipboard.writeText(restored);
      notify('Harpo copied the selection with the original values.');
    } catch {
      // Safari only allows clipboard writes from a click in the page.
      notify('Harpo: click Copy to copy the selection with the original values.', () =>
        navigator.clipboard.writeText(restored),
      );
    }
  }

  // Shows a short notice in a closed shadow root, so page styles and scripts
  // cannot reach it. Notices never contain sensitive values.
  let currentToast;
  function notify(message, onCopy) {
    currentToast?.remove();
    const host = document.createElement('harpo-toast');
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; }
      div { display: flex; gap: 12px; align-items: center; max-width: 360px; padding: 10px 14px;
            border-radius: 8px; background: #1f2937; color: #fff; font: 14px/1.4 system-ui, sans-serif;
            box-shadow: 0 4px 12px rgb(0 0 0 / 0.3); }
      button { font: inherit; padding: 4px 10px; border: 0; border-radius: 6px; background: #fff;
               color: #1f2937; cursor: pointer; }`;
    const box = document.createElement('div');
    box.setAttribute('role', 'status');
    box.textContent = message;
    if (onCopy) {
      const button = document.createElement('button');
      button.textContent = 'Copy';
      button.addEventListener('click', () => {
        onCopy();
        host.remove();
      });
      box.append(button);
    }
    root.append(style, box);
    document.documentElement.append(host);
    currentToast = host;
    setTimeout(() => host.remove(), onCopy ? 15000 : 4000);
  }
})();
