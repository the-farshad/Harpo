// Settings shared by the content script and the options page, stored in
// storage.local. Loaded as a script (sets globalThis.Harpo) and by the Node
// tests (CommonJS export).
(() => {
  'use strict';

  const DEFAULT_SETTINGS = {
    customTerms: [],
    // Detector groups (credentials, personal, network, custom); a group is
    // on unless it is set to false.
    categories: {},
    // Built-in AI sites (match patterns from manifest.json) turned off.
    disabledSites: [],
    // Match patterns of sites the user added, such as *://chat.example.com/*.
    extraSites: [],
    // Mask pastes on every website.
    allSites: false,
    // Put original values back when the user copies with Ctrl+C or ⌘C.
    restoreOnCopy: false,
  };

  // Whether a hostname is covered by a match pattern such as
  // https://chatgpt.com/*, *://*.example.com/*, or *://*/*.
  function hostMatches(hostname, pattern) {
    const host = pattern.split('/')[2];
    if (host === '*') return true;
    return host.startsWith('*.')
      ? hostname === host.slice(2) || hostname.endsWith(host.slice(1))
      : hostname === host;
  }

  // Turns what the user typed (chat.example.com, *.example.com, or a URL)
  // into a match pattern for http and https, or null if it is not a host.
  function toMatchPattern(input) {
    const host = input
      .trim()
      .toLowerCase()
      .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
      .split(/[/?#]/)[0]
      .replace(/:\d+$/, '');
    return /^(\*\.)?([a-z0-9-]+\.)*[a-z0-9-]+$/.test(host) ? `*://${host}/*` : null;
  }

  const exported = { DEFAULT_SETTINGS, hostMatches, toMatchPattern };
  if (typeof module === 'object') module.exports = exported;
  else globalThis.Harpo = { ...globalThis.Harpo, ...exported };
})();
