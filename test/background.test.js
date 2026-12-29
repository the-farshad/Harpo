const test = require('node:test');
const assert = require('node:assert/strict');

// A fake extension API without contextMenus or commands, as on Firefox for
// Android, that records content script registrations. Like Firefox, its
// getManifest reports content script files as full URLs.
const listeners = { installed: [], storage: [] };
const state = { settings: {}, granted: new Set(), registered: [] };
const ignored = { addListener() {} };
const manifest = structuredClone(require('../src/manifest.json'));
manifest.content_scripts[0].js = manifest.content_scripts[0].js.map((file) => `moz-extension://test-uuid/${file}`);
globalThis.browser = {
  runtime: {
    getManifest: () => manifest,
    getURL: (path) => `moz-extension://test-uuid${path}`,
    onInstalled: { addListener: (fn) => listeners.installed.push(fn) },
  },
  storage: {
    local: { get: async (defaults) => ({ ...defaults, ...state.settings }) },
    onChanged: { addListener: (fn) => listeners.storage.push(fn) },
  },
  permissions: { contains: async ({ origins }) => state.granted.has(origins[0]), onAdded: ignored, onRemoved: ignored },
  scripting: {
    unregisterContentScripts: async () => {
      state.registered = [];
    },
    registerContentScripts: async (scripts) => {
      state.registered = scripts;
    },
  },
  tabs: {},
};
require('../src/background.js');
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const changeSettings = async (settings, granted) => {
  state.settings = settings;
  state.granted = new Set(granted);
  listeners.storage[0](Object.fromEntries(Object.keys(settings).map((key) => [key, {}])), 'local');
  await settle();
};

test('runs without context menus or keyboard shortcuts', async () => {
  assert.equal(listeners.installed.length, 1);
  assert.doesNotThrow(() => listeners.installed[0]());
  await settle();
  assert.deepEqual(state.registered, []);
});

test('registers the content script only on added sites the browser allows', async () => {
  await changeSettings({ extraSites: ['*://chat.example.com/*', '*://denied.example/*'] }, ['*://chat.example.com/*']);
  assert.deepEqual(
    state.registered.map((script) => script.matches),
    [['*://chat.example.com/*']],
  );
  assert.deepEqual(state.registered[0].js, ['detectors.js', 'masker.js', 'settings.js', 'content.js']);
  assert.equal(state.registered[0].runAt, 'document_start');
});

test('all websites replaces the list, and losing access unregisters it', async () => {
  await changeSettings({ extraSites: ['*://chat.example.com/*'], allSites: true }, ['*://*/*']);
  assert.deepEqual(
    state.registered.map((script) => script.matches),
    [['*://*/*']],
  );
  await changeSettings({ allSites: true }, []);
  assert.deepEqual(state.registered, []);
});
