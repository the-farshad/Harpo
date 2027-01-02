# Harpo privacy policy

Last updated: January 2, 2027

Harpo is a browser extension that masks credentials and personal data in text
you paste into AI chat websites. Everything it does happens in your browser.
Harpo does not collect, transmit, sell, or share any data, and it makes no
network requests.

## What Harpo handles and where it stays

- **Text you paste.** On the supported AI chat sites, and on sites you add in
  the settings, Harpo scans pasted text for sensitive values such as API keys,
  passwords, email addresses, card numbers, phone numbers, and IP addresses,
  and replaces them with placeholders such as `[EMAIL_1]` before the page
  receives the text. The mapping from placeholders to original values is kept
  only in the memory of that browser tab. It is never written to disk or sent
  anywhere, and it is deleted when the tab is reloaded or closed.
- **The clipboard.** Harpo reads the clipboard when you use its masked-paste
  shortcut, and after you click a site's Copy button in a tab where it has
  masked something, so that it can put the original values back. It writes
  to the clipboard when it copies text with the original values restored.
  Clipboard contents are not stored or sent anywhere.
- **Settings.** Your custom terms, the sites you add, and your choices on the
  settings page are stored in the browser's local extension storage on your
  device. They are not synced to other devices.

Harpo has no analytics, advertising, or tracking, and it does not load or run
remote code.

## Contact

Questions and problem reports: <https://github.com/the-farshad/Harpo/issues>
