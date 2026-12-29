const test = require('node:test');
const assert = require('node:assert/strict');

// Firefox for Android has no contextMenus or commands API.
test('background script runs without context menus or keyboard shortcuts', () => {
  const listeners = [];
  globalThis.browser = {
    runtime: { getManifest: () => require('../src/manifest.json'), onInstalled: { addListener: (fn) => listeners.push(fn) } },
    tabs: {},
    scripting: {},
  };
  try {
    assert.doesNotThrow(() => require('../src/background.js'));
    assert.equal(listeners.length, 1);
    assert.doesNotThrow(() => listeners[0]());
  } finally {
    delete globalThis.browser;
  }
});
