// Replaces sensitive values with typed placeholders and restores them.
// One MaskSession lives in each tab's content script; its mapping is kept
// only in memory and is never stored or sent anywhere.
(() => {
  'use strict';

  const { PLACEHOLDER, findSensitive } =
    typeof module === 'object' ? require('./detectors.js') : globalThis.Harpo;

  class MaskSession {
    #originals = new Map(); // placeholder -> original value
    #placeholders = new Map(); // original value -> placeholder
    #counters = new Map(); // type -> last number used

    // Returns the masked text and what was masked: { text, findings }.
    // The same value always gets the same placeholder within a session.
    // `categories` is passed to findSensitive.
    mask(text, customTerms = [], categories = {}) {
      const findings = findSensitive(text, customTerms, categories);
      let masked = '';
      let last = 0;
      for (const finding of findings) {
        finding.placeholder = this.#placeholderFor(finding.type, finding.value);
        masked += text.slice(last, finding.start) + finding.placeholder;
        last = finding.end;
      }
      return { text: masked + text.slice(last), findings };
    }

    // Puts original values back; unknown placeholders are left as they are.
    restore(text) {
      return text.replace(PLACEHOLDER, (placeholder) => this.#originals.get(placeholder) ?? placeholder);
    }

    entries() {
      return [...this.#originals].map(([placeholder, value]) => ({ placeholder, value }));
    }

    // Forgets the originals but keeps counting, so a placeholder already sent
    // to an AI site is never reused for a different value.
    clear() {
      this.#originals.clear();
      this.#placeholders.clear();
    }

    #placeholderFor(type, value) {
      let placeholder = this.#placeholders.get(value);
      if (!placeholder) {
        const number = (this.#counters.get(type) ?? 0) + 1;
        this.#counters.set(type, number);
        placeholder = `[${type}_${number}]`;
        this.#placeholders.set(value, placeholder);
        this.#originals.set(placeholder, value);
      }
      return placeholder;
    }
  }

  if (typeof module === 'object') module.exports = { MaskSession };
  else globalThis.Harpo = { ...globalThis.Harpo, MaskSession };
})();
