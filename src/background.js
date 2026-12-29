// Background script: keyboard shortcuts, the context menu, and the content
// script registration for sites added on the options page. It only relays
// commands; masking and the placeholder mapping stay in the tab's content
// script, so sensitive values never pass through here.
const api = globalThis.browser ?? globalThis.chrome;
const [aiSites] = api.runtime.getManifest().content_scripts;
// Firefox reports these files as full moz-extension:// URLs, but content
// script registration only accepts paths relative to the extension root.
const contentScriptFiles = aiSites.js.map((file) => new URL(file, api.runtime.getURL('/')).pathname.slice(1));
const EXTRA_SITES_SCRIPT = 'extra-sites';

// Firefox for Android has no context menus or keyboard shortcuts, so these
// APIs are missing there; automatic masking and the popup still work.
api.runtime.onInstalled.addListener(() => {
  api.contextMenus?.create({
    id: 'copy-restored',
    title: 'Copy with originals restored',
    contexts: ['selection'],
    documentUrlPatterns: aiSites.matches,
  });
  scheduleSync();
});

api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.extraSites || changes.allSites)) scheduleSync();
});
api.permissions.onAdded.addListener(scheduleSync);
api.permissions.onRemoved.addListener(scheduleSync);

// Runs syncs one at a time, so unregistering and registering never overlap.
let syncing = Promise.resolve();
function scheduleSync() {
  syncing = syncing.then(syncExtraSites).catch((error) => console.warn(`Harpo: ${error.message}`));
}

// Registers the content script on the sites added on the options page, or on
// every website, limited to the sites the browser lets Harpo access.
async function syncExtraSites() {
  const { extraSites, allSites } = await api.storage.local.get({ extraSites: [], allSites: false });
  const granted = [];
  for (const origin of allSites ? ['*://*/*'] : extraSites) {
    if (await api.permissions.contains({ origins: [origin] })) granted.push(origin);
  }
  await api.scripting.unregisterContentScripts({ ids: [EXTRA_SITES_SCRIPT] }).catch(() => {});
  if (granted.length) {
    await api.scripting.registerContentScripts([
      { id: EXTRA_SITES_SCRIPT, matches: granted, excludeMatches: aiSites.matches, js: contentScriptFiles, runAt: 'document_start' },
    ]);
  }
  await api.contextMenus?.update('copy-restored', { documentUrlPatterns: [...aiSites.matches, ...granted] });
}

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
      await api.scripting.executeScript({ target: { tabId: tab.id }, files: contentScriptFiles });
      await api.tabs.sendMessage(tab.id, { type });
    } catch (error) {
      console.warn(`Harpo cannot run on this page: ${error.message}`);
    }
  }
}
