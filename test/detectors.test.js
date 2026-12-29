const test = require('node:test');
const assert = require('node:assert/strict');
const { findSensitive, luhnValid, isIpv6 } = require('../src/detectors.js');

// Fake credentials are built by concatenation so secret scanners do not flag
// this file.
const fake = {
  aws: 'AKIA' + 'ABCDEFGHIJKLMNOP',
  github: 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8',
  openai: 'sk-' + 'proj-' + 'abcdefghijklmnopqrstuvwx',
  anthropic: 'sk-' + 'ant-' + 'api03-abcdefghijklmnopqrstuv',
  stripe: 'sk_' + 'live_' + 'abcdefghijklmnopqrstuvwx',
  slack: 'xox' + 'b-1234567890-abcdefghij',
  google: 'AIza' + 'SyA1234567890abcdefghijklmnopqrstuv',
  jwt: 'eyJ' + 'hbGciOiJIUzI1NiJ9.eyJ' + 'zdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop',
  pemBegin: '-----BEGIN RSA ' + 'PRIVATE KEY-----',
  pemEnd: '-----END RSA ' + 'PRIVATE KEY-----',
};

const found = (text, terms, categories) =>
  findSensitive(text, terms, categories).map(({ type, value }) => [type, value]);

test('each category can be turned off', () => {
  const text = `key ${fake.aws} mail jane@example.com host 10.0.0.5 at Acme`;
  const all = [
    ['AWS_KEY', fake.aws],
    ['EMAIL', 'jane@example.com'],
    ['IP', '10.0.0.5'],
    ['TERM', 'Acme'],
  ];
  assert.deepEqual(found(text, ['acme']), all);
  assert.deepEqual(found(text, ['acme'], { personal: false }), all.filter(([type]) => type !== 'EMAIL'));
  assert.deepEqual(found(text, ['acme'], { credentials: false, network: false, custom: false }), [
    ['EMAIL', 'jane@example.com'],
  ]);
  assert.deepEqual(found(text, ['acme'], { credentials: true, personal: true, network: true, custom: true }), all);
});

test('vendor credentials', () => {
  assert.deepEqual(found(`aws ${fake.aws}`), [['AWS_KEY', fake.aws]]);
  assert.deepEqual(found(`token ${fake.github}`), [['GITHUB_TOKEN', fake.github]]);
  assert.deepEqual(found(fake.openai), [['API_KEY', fake.openai]]);
  assert.deepEqual(found(fake.anthropic), [['ANTHROPIC_KEY', fake.anthropic]]);
  assert.deepEqual(found(fake.stripe), [['STRIPE_KEY', fake.stripe]]);
  assert.deepEqual(found(fake.slack), [['SLACK_TOKEN', fake.slack]]);
  assert.deepEqual(found(fake.google), [['GOOGLE_KEY', fake.google]]);
  assert.deepEqual(found(`jwt=${fake.jwt}`), [['JWT', fake.jwt]]);
});

test('private keys, including keys cut off before the END line', () => {
  const key = `${fake.pemBegin}\nMIIEowIBAAKCAQEA\n${fake.pemEnd}`;
  assert.deepEqual(found(`before\n${key}\nafter`), [['PRIVATE_KEY', key]]);
  const partial = `${fake.pemBegin}\nMIIEowIBAAKCAQEA`;
  assert.deepEqual(found(partial), [['PRIVATE_KEY', partial]]);
});

test('only the secret part of URLs, headers, and assignments is masked', () => {
  assert.deepEqual(found('postgres://admin:s3cr3t!@db.example.com:5432/app'), [['PASSWORD', 's3cr3t!']]);
  assert.deepEqual(found('Authorization: Bearer abcdefghijklmnop1234'), [['TOKEN', 'abcdefghijklmnop1234']]);
  assert.deepEqual(found('DB_PASSWORD=hunter22'), [['SECRET', 'hunter22']]);
  assert.deepEqual(found('{"api_key": "abc123xyz"}'), [['SECRET', 'abc123xyz']]);
  assert.deepEqual(found("client_secret = 'x9'"), [['SECRET', 'x9']]);
  assert.deepEqual(found('password: "correct horse battery"'), [['SECRET', 'correct horse battery']]);
});

test('a specific credential wins over the generic assignment rule', () => {
  assert.deepEqual(found(`OPENAI_API_KEY=${fake.openai}`), [['API_KEY', fake.openai]]);
});

test('names that only contain a keyword are not secrets', () => {
  assert.deepEqual(found('max_tokens: 4096'), []);
  assert.deepEqual(found('tokenizer = bert-base'), []);
  assert.deepEqual(found('author: Jane Doe'), []);
});

test('personal information', () => {
  assert.deepEqual(found('mail jane.doe+ai@example.co.uk now'), [['EMAIL', 'jane.doe+ai@example.co.uk']]);
  assert.deepEqual(found('card 4111 1111 1111 1111'), [['CARD', '4111 1111 1111 1111']]);
  assert.deepEqual(found('card 4111 1111 1111 1112'), []);
  assert.deepEqual(found('ssn 123-45-6789'), [['SSN', '123-45-6789']]);
  assert.deepEqual(found('call +1 (555) 123-4567'), [['PHONE', '+1 (555) 123-4567']]);
  assert.deepEqual(found('call +44 20 7946 0958'), [['PHONE', '+44 20 7946 0958']]);
  assert.deepEqual(found('call 555-123-4567'), [['PHONE', '555-123-4567']]);
  assert.deepEqual(found('released 2026-12-29'), []);
});

test('network details', () => {
  assert.deepEqual(found('host 192.168.1.10.'), [['IP', '192.168.1.10']]);
  assert.deepEqual(found('local 127.0.0.1 and version 1.2.3.4.5'), []);
  assert.deepEqual(found('addr 2001:db8::8a2e:370:7334/64'), [['IP', '2001:db8::8a2e:370:7334']]);
  assert.deepEqual(found('at 10:30:00 with ::1 and std::vector'), []);
  assert.deepEqual(found('mac 00:1A:2B:3C:4D:5E'), [['MAC', '00:1A:2B:3C:4D:5E']]);
  assert.deepEqual(found('ssh db01.prod.internal'), [['HOST', 'db01.prod.internal']]);
  assert.deepEqual(found('ssh my_db.prod.internal'), [['HOST', 'my_db.prod.internal']]);
  assert.deepEqual(found('edit settings.local.json'), []);
});

test('custom terms match whole words, ignoring case', () => {
  assert.deepEqual(found('Acme ships ACME-cloud, not Acmeville', ['acme']), [
    ['TERM', 'Acme'],
    ['TERM', 'ACME'],
  ]);
  assert.deepEqual(found('Project Blue Falcon (c++)', ['blue falcon', 'c++']), [
    ['TERM', 'Blue Falcon'],
    ['TERM', 'c++'],
  ]);
});

test('an email or host containing a custom term is masked as a whole', () => {
  assert.deepEqual(found('ops@acme.internal', ['acme']), [['EMAIL', 'ops@acme.internal']]);
  assert.deepEqual(found('ssh db.acme.internal', ['acme']), [['HOST', 'db.acme.internal']]);
});

test('existing placeholders are never matched again', () => {
  assert.deepEqual(found('password = [SECRET_1] and [EMAIL_2]'), []);
});

test('long runs of pattern characters are scanned in linear time', () => {
  const runs = ['a.', 'Ab+9-.', 'a', '1 ', '1:', 'a@', '+1 ', '[A', 'eyJ', 'sk-'];
  for (const unit of runs) {
    const text = unit.repeat(Math.ceil(200_000 / unit.length));
    const start = performance.now();
    findSensitive(text, ['acme']);
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 2000, `${JSON.stringify(unit)} run took ${elapsed.toFixed(0)} ms`);
  }
});

test('helpers', () => {
  assert.equal(luhnValid('4012888888881881'), true);
  assert.equal(luhnValid('4012888888881882'), false);
  assert.equal(isIpv6('fe80::1ff:fe23:4567:890a'), true);
  assert.equal(isIpv6('1:2:3:4:5:6:7:8'), true);
  assert.equal(isIpv6('1:2:3'), false);
  assert.equal(isIpv6('::'), false);
});
