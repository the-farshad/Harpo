// Detection of credentials, personal data, network details, and custom terms.
// Loaded as a content script (sets globalThis.Harpo) and by the Node tests
// (CommonJS export).
(() => {
  'use strict';

  // Placeholders this extension inserts, such as [EMAIL_1] or [AWS_KEY_12].
  const PLACEHOLDER = /\[[A-Z][A-Z0-9_]*_\d+\]/g;

  // Detectors run in this order, and earlier ones win when matches overlap, so
  // specific formats come before generic ones. If a pattern has capture
  // groups, the first group that matched is the sensitive value and the rest
  // of the match (such as `password=`) stays visible; otherwise the whole
  // match is the value. Every pattern needs the `g` and `d` flags.
  //
  // Patterns that start with a repeated character class begin with a
  // lookbehind for that class, so a match can only start at the beginning of
  // a run. Without it, a long run such as `a.a.a.…` is rescanned from every
  // position, which takes quadratic time and can freeze the page on paste.
  //
  // Detectors are grouped by the categories that can be turned off on the
  // options page.
  const DETECTORS_BY_CATEGORY = {
    credentials: [
      {
        type: 'PRIVATE_KEY',
        // A key cut off before its END line is masked to the end of the text.
        pattern:
          /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----|$)/gd,
      },
      { type: 'AWS_KEY', pattern: /\b(?:AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16}\b/gd },
      { type: 'GITHUB_TOKEN', pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_\w{22,255})\b/gd },
      { type: 'GITLAB_TOKEN', pattern: /\bglpat-[\w-]{20,}/gd },
      { type: 'ANTHROPIC_KEY', pattern: /\bsk-ant-[\w-]{20,}/gd },
      { type: 'API_KEY', pattern: /\bsk-[\w-]{20,}/gd }, // OpenAI and other sk- keys
      { type: 'STRIPE_KEY', pattern: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}\b/gd },
      { type: 'SLACK_TOKEN', pattern: /\bxox[abposr]-[A-Za-z0-9-]{10,}/gd },
      { type: 'WEBHOOK_URL', pattern: /https:\/\/hooks\.slack\.com\/services\/[\w/-]+/gd },
      { type: 'GOOGLE_KEY', pattern: /\bAIza[\w-]{35}(?![\w-])/gd },
      { type: 'NPM_TOKEN', pattern: /\bnpm_[A-Za-z0-9]{36}\b/gd },
      { type: 'HF_TOKEN', pattern: /\bhf_[A-Za-z0-9]{30,}\b/gd },
      { type: 'JWT', pattern: /\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}/gd },
      // Password inside a URL: postgres://user:PASSWORD@host
      { type: 'PASSWORD', pattern: /(?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/[^\s:/@]*:([^\s/@]+)@/gid },
      {
        type: 'TOKEN',
        pattern: /(?:\bBearer|\bAuthorization["']?[ \t]*[:=][ \t]*["']?Basic)[ \t]+([\w.~+/-]{16,}=*)/gd,
      },
      // Values assigned to secret-looking names: DB_PASSWORD=..., "api_key": "..."
      // The name must end at the separator, so `max_tokens: 4096` is not matched.
      {
        type: 'SECRET',
        pattern:
          /(?:passw(?:or)?d|pwd|passphrase|secret|token|api[_-]?key|(?:access|private|secret|account|client|signing|encryption)[_-]?key|credentials?)["']?[ \t]*(?:=>|:=|[:=])[ \t]*(?:"([^"\n]+)"|'([^'\n]+)'|([^\s"'`,;)\]}]{4,}))/gid,
        validate: shouldMaskAssignedValue,
      },
    ],

    personal: [
      { type: 'EMAIL', pattern: /(?<![\w.%+-])[\w.%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/gd },
      { type: 'CARD', pattern: /\b(?:\d[ -]?){12,18}\d\b/gd, validate: luhnValid },
      { type: 'SSN', pattern: /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/gd },
      {
        type: 'PHONE',
        // International numbers need a leading +; others need the US 3-3-4 layout.
        pattern:
          /(?<![\w+])(?:\+\d{1,3}[ .-]?(?:\(\d{1,4}\)[ .-]?)?\d{1,4}(?:[ .-]?\d{2,4}){1,4}|(?:\(\d{3}\)[ .]?|\d{3}[ .-])\d{3}[ .-]\d{4})(?![\w-])/gd,
        validate: (value) => {
          const digits = value.replace(/\D/g, '').length;
          return digits >= 8 && digits <= 15;
        },
      },
    ],

    network: [
      {
        type: 'MAC',
        pattern: /\b(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\b|\b(?:[0-9A-Fa-f]{2}-){5}[0-9A-Fa-f]{2}\b/gd,
      },
      { type: 'IP', pattern: /(?<![\w:.])(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}(?![\w:]|\.\d)/gd, validate: isIpv6 },
      {
        type: 'IP',
        pattern: /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?!\w|\.\d)/gd,
        validate: (value) => value !== '127.0.0.1' && value !== '0.0.0.0',
      },
      {
        type: 'HOST',
        // Names under private-use domains; `settings.local.json` is not a host.
        // Labels may contain `_`, as names like my_db.prod.internal occur.
        pattern:
          /(?<![\w.-])(?:\w(?:[\w-]{0,61}\w)?\.)+(?:local|localdomain|internal|intranet|corp|lan|home\.arpa)(?!\.?[\w-])/gid,
      },
    ],
  };

  // Decides whether a value assigned to a secret-looking name (the SECRET
  // detector above) is a real secret. Called with the value only, for example
  // `hunter22` from `DB_PASSWORD=hunter22`, or `process.env.DB_PASSWORD` from
  // `password: process.env.DB_PASSWORD`. Returning true masks the value.
  function shouldMaskAssignedValue(value) {
    // TODO: return false for values that are clearly not secrets.
    return true;
  }

  function luhnValid(value) {
    const digits = value.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return false;
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let digit = Number(digits[digits.length - 1 - i]);
      if (i % 2 === 1) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
    }
    return sum % 10 === 0;
  }

  // Rejects look-alikes such as times (10:30:00) and the loopback address ::1.
  function isIpv6(value) {
    const halves = value.split('::');
    if (halves.length > 2 || value === '::1') return false;
    const groups = halves.flatMap((half) => (half ? half.split(':') : []));
    if (!groups.every((group) => /^[0-9A-Fa-f]{1,4}$/.test(group))) return false;
    return halves.length === 2 ? groups.length >= 1 && groups.length <= 7 : groups.length === 8;
  }

  // Custom terms match as whole words, ignoring case; longer terms win.
  function customTermDetector(terms) {
    const alternatives = [...terms]
      .sort((a, b) => b.length - a.length)
      .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return {
      type: 'TERM',
      pattern: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}_])`, 'gdiu'),
    };
  }

  // Returns non-overlapping findings sorted by position:
  // [{ type, start, end, value }]. Placeholders already in the text are
  // never matched, so masking masked text changes nothing. `categories`
  // turns groups off, for example { personal: false }; custom terms are the
  // `custom` group. A group is on unless it is set to false.
  function findSensitive(text, customTerms = [], categories = {}) {
    const claimed = new Uint8Array(text.length);
    for (const match of text.matchAll(PLACEHOLDER)) {
      claimed.fill(1, match.index, match.index + match[0].length);
    }

    const detectors = Object.entries(DETECTORS_BY_CATEGORY).flatMap(([category, list]) =>
      categories[category] === false ? [] : list,
    );
    const terms = categories.custom === false ? [] : customTerms.map((term) => term.trim()).filter(Boolean);
    if (terms.length) detectors.push(customTermDetector(terms));

    const findings = [];
    for (const { type, pattern, validate } of detectors) {
      for (const match of text.matchAll(pattern)) {
        const group = match.indices.findIndex((range, i) => i > 0 && range);
        const [start, end] = match.indices[group > 0 ? group : 0];
        const value = text.slice(start, end);
        if (validate && !validate(value)) continue;
        if (claimed.subarray(start, end).includes(1)) continue;
        claimed.fill(1, start, end);
        findings.push({ type, start, end, value });
      }
    }
    return findings.sort((a, b) => a.start - b.start);
  }

  const exported = { PLACEHOLDER, findSensitive, luhnValid, isIpv6 };
  if (typeof module === 'object') module.exports = exported;
  else globalThis.Harpo = { ...globalThis.Harpo, ...exported };
})();
