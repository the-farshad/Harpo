const test = require('node:test');
const assert = require('node:assert/strict');
const { toMatchPattern, hostMatches } = require('../src/settings.js');

test('site names and URLs become match patterns', () => {
  assert.equal(toMatchPattern('chat.example.com'), '*://chat.example.com/*');
  assert.equal(toMatchPattern('  https://Chat.Example.com:8443/path?q=1 '), '*://chat.example.com/*');
  assert.equal(toMatchPattern('*.example.com'), '*://*.example.com/*');
  assert.equal(toMatchPattern('localhost'), '*://localhost/*');
  assert.equal(toMatchPattern('not a site'), null);
  assert.equal(toMatchPattern('*'), null);
  assert.equal(toMatchPattern(''), null);
});

test('host matching follows match pattern rules', () => {
  assert.ok(hostMatches('chatgpt.com', 'https://chatgpt.com/*'));
  assert.ok(!hostMatches('evilchatgpt.com', 'https://chatgpt.com/*'));
  assert.ok(hostMatches('www.perplexity.ai', 'https://*.perplexity.ai/*'));
  assert.ok(hostMatches('perplexity.ai', 'https://*.perplexity.ai/*'));
  assert.ok(!hostMatches('notperplexity.ai', 'https://*.perplexity.ai/*'));
  assert.ok(hostMatches('anything.example', '*://*/*'));
});
