// Background script: keyboard shortcuts and the context menu. It only relays
// commands; masking and the placeholder mapping stay in the tab's content
// script, so sensitive values never pass through here.
const api = globalThis.browser ?? globalThis.chrome;
const [aiSites] = api.runtime.getManifest().content_scripts;

// Firefox for Android has no context menus or keyboard shortcuts, so these
// APIs are missing there; automatic masking and the popup still work.
api.runtime.onInstalled.addListener(() => {
  api.contextMenus?.create({
    id: 'copy-restored',
    title: 'Copy with originals restored',
    contexts: ['selection'],
    documentUrlPatterns: aiSites.matches,
  });
});

api.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'copy-restored') sendCommand(tab, 'copy-restored');
});

api.commands?.onCommand.addListener(async (command, tab) => {
  tab ??= (await api.tabs.query({ active: true, currentWindow: true }))[0];
  sendCommand(tab, command);
});

// Sends a command to the tab's content script. Outside the AI sites the
// script is not loaded yet, so it is injected first; the shortcut or menu
// click grants temporary access to the tab (activeTab permission).
async function sendCommand(tab, type) {
  try {
    await api.tabs.sendMessage(tab.id, { type });
  } catch {
    try {
      await api.scripting.executeScript({ target: { tabId: tab.id }, files: aiSites.js });
      await api.tabs.sendMessage(tab.id, { type });
    } catch (error) {
      console.warn(`Harpo cannot run on this page: ${error.message}`);
    }
  }
}
