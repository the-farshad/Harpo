const test = require('node:test');
const assert = require('node:assert/strict');
const { MaskSession } = require('../src/masker.js');

const text = 'Email alice@example.com or bob@example.com from 10.0.0.5; again alice@example.com.';

test('masks with typed, numbered placeholders and reuses them for repeated values', () => {
  const { text: masked, findings } = new MaskSession().mask(text);
  assert.equal(masked, 'Email [EMAIL_1] or [EMAIL_2] from [IP_1]; again [EMAIL_1].');
  assert.deepEqual(
    findings.map((f) => f.placeholder),
    ['[EMAIL_1]', '[EMAIL_2]', '[IP_1]', '[EMAIL_1]'],
  );
});

test('restores originals and leaves unknown placeholders alone', () => {
  const session = new MaskSession();
  const { text: masked } = session.mask(text);
  assert.equal(session.restore(masked), text);
  assert.equal(session.restore('Reply to [EMAIL_2], not [EMAIL_9].'), 'Reply to bob@example.com, not [EMAIL_9].');
});

test('masking already masked text changes nothing', () => {
  const session = new MaskSession();
  const { text: masked } = session.mask(text);
  assert.equal(session.mask(masked).text, masked);
});

test('custom terms are masked', () => {
  const { text: masked } = new MaskSession().mask('Acme rollout for Acme', ['acme']);
  assert.equal(masked, '[TERM_1] rollout for [TERM_1]');
});

test('clear forgets originals but never reuses a placeholder number', () => {
  const session = new MaskSession();
  session.mask('alice@example.com');
  session.clear();
  assert.deepEqual(session.entries(), []);
  assert.equal(session.restore('[EMAIL_1]'), '[EMAIL_1]');
  assert.equal(session.mask('carol@example.com').text, '[EMAIL_2]');
  assert.deepEqual(session.entries(), [{ placeholder: '[EMAIL_2]', value: 'carol@example.com' }]);
});
