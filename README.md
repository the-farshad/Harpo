# Harpo – Secret Masker for AI Chats

<img src="src/icons/icon-128.png" width="64" alt="">

Harpo is a browser extension for Firefox, Chromium-based browsers (Chrome, Edge,
Brave), and Safari. It masks credentials and personal data in text you
paste into AI chat websites. Each sensitive value is replaced with a typed
placeholder such as `[AWS_KEY_1]` or `[EMAIL_2]`, so the AI still understands
the structure of the text without seeing the values. When you copy the AI's
reply, Harpo can put the original values back.

## How it works

- **Automatic masking.** When you paste (Ctrl+V or ⌘V) into the chat box of a
  [supported site](#supported-sites), Harpo masks the text before the page
  receives it and shows a short notice listing what it masked. Within a tab,
  the same value always gets the same placeholder.
- **Masked paste anywhere.** <kbd>Alt+Shift+V</kbd> (<kbd>Option+Shift+V</kbd>
  on a Mac) pastes the clipboard with sensitive data masked into the focused
  text field on any website.
- **Copy with originals restored.** When you copy a reply, with Ctrl+C or ⌘C
  or with the site's Copy button, the clipboard receives the text with every
  placeholder of the tab replaced by its original value. Pasting that text
  into a supported site masks it again. To keep the placeholders in copied
  text, so it stays safe to share, turn off **Put the original values back
  when I copy** on the options page (on by default). Right-click → **Copy
  with originals restored**, or <kbd>Alt+Shift+U</kbd>
  (<kbd>Option+Shift+U</kbd> on a Mac), copies with the original values
  either way.
- **Popup.** The toolbar button lists the placeholders of the current tab and
  their original values. **Clear** forgets them; placeholder numbers are not
  reused afterward.

The placeholder mapping is kept only in the memory of the tab's content
script, where the website's own scripts cannot read it. It is never stored or
sent anywhere, and it is lost when the tab is reloaded or closed. Placeholders
pasted before a reload can no longer be restored. Restored values are written
to the clipboard only, never into the page, so the AI site cannot read them.

## What it detects

| Category | Placeholder types | Examples |
| --- | --- | --- |
| Credentials | `PRIVATE_KEY`, `AWS_KEY`, `GITHUB_TOKEN`, `GITLAB_TOKEN`, `ANTHROPIC_KEY`, `API_KEY`, `STRIPE_KEY`, `SLACK_TOKEN`, `WEBHOOK_URL`, `GOOGLE_KEY`, `NPM_TOKEN`, `HF_TOKEN`, `JWT` | PEM private keys, vendor tokens with known prefixes, JSON Web Tokens |
| Credentials in context | `PASSWORD`, `TOKEN`, `SECRET` | `postgres://user:PASSWORD@host`, `Authorization: Bearer …`, `DB_PASSWORD=…`, `"api_key": "…"` (only the value is masked) |
| Personal information | `EMAIL`, `CARD`, `SSN`, `PHONE` | Email addresses, card numbers that pass the Luhn check, US Social Security numbers, phone numbers with a `+` country code or in US format |
| Network details | `IP`, `MAC`, `HOST` | IPv4 and IPv6 addresses (except loopback), MAC addresses, hostnames under `.internal`, `.local`, `.corp`, `.lan`, `.intranet`, `.localdomain`, `.home.arpa` |
| Custom terms | `TERM` | Words you list on the options page, matched as whole words ignoring case |

All categories are masked by default. Each one (credentials, personal
information, network details, custom terms) can be turned off on the options
page. Settings and custom terms are kept in the browser's local storage on this
device only.

## Supported sites

Harpo masks pastes automatically on these sites by default: ChatGPT
(`chatgpt.com`, `chat.openai.com`), Claude (`claude.ai`), Gemini
(`gemini.google.com`), Google AI Studio (`aistudio.google.com`), Microsoft
Copilot (`copilot.microsoft.com`), Perplexity (`perplexity.ai`), DeepSeek
(`chat.deepseek.com`), Mistral Le Chat (`chat.mistral.ai`), Grok (`grok.com`),
and Meta AI (`www.meta.ai`).

On the options page you can:

- turn off any of these sites;
- add other sites, such as `chat.example.com` or `*.example.com`;
- turn on **Mask pastes on all websites** (off by default).

When you save added sites or all websites, the browser asks you to allow
Harpo access to them. A built-in site you turned off stays off, even with all
websites on. On any site, <kbd>Alt+Shift+V</kbd> pastes masked text without
changing settings.

## Install for development

### Firefox (140 or later)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and select `src/manifest.json`.
3. If masking does not start on a supported site, open `about:addons`, select
   Harpo, and allow the site access on the **Permissions** tab.

### Chrome, Edge, Brave (Chromium 121 or later)

1. Open `chrome://extensions` (`edge://extensions` in Edge).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `src` folder.

### Safari (16.4 or later; keyboard shortcuts need Safari 26)

Safari extensions are built on macOS with Xcode.

1. Convert the extension into an Xcode project:

   ```sh
   xcrun safari-web-extension-converter src --app-name Harpo
   ```

2. Build and run the generated app in Xcode.
3. In Safari, allow unsigned extensions in the developer settings, then turn
   on Harpo under **Settings → Extensions**.
4. Safari runs Harpo on a site only after you grant access: open each AI site,
   click the Harpo toolbar button, and allow access to the site.

On a Mac, Alt is the Option key: the shortcuts are <kbd>Option+Shift+V</kbd>
and <kbd>Option+Shift+U</kbd>. To change them, use **Manage Extension
Shortcuts** in `about:addons` (Firefox) or `chrome://extensions/shortcuts`
(Chromium).

## Browser differences

- Safari does not support the `clipboardRead` permission, so
  <kbd>Alt+Shift+V</kbd> asks you to paste with ⌘V instead and masks that
  paste, and a site's Copy button copies the placeholders; select the text
  and press ⌘C to get the original values. Safari also allows clipboard
  writes only after a click in the page, so **Copy with originals restored**
  shows a **Copy** button to click.
- Firefox for Android (142 or later) masks pastes on the supported sites and
  shows the popup, but has no keyboard shortcuts or right-click menus, so
  **Copy with originals restored** and masked paste on other sites are not
  available there. Pasting from a keyboard app's clipboard suggestions may
  insert text without a paste event, which Harpo cannot see; use the
  long-press **Paste** menu instead.
- In Safari, turning on all websites lets Harpo ask for access to each site
  you visit from its toolbar button, instead of granting every site at once.
- The shortcuts read and write the clipboard only on `https:` pages.

## Limitations

- Detection is pattern-based. It can miss secrets that have no recognizable
  format, such as a bare password without a `password=` label, and it can mask
  harmless values that look like phone numbers, IP addresses, or card numbers.
- Only pasting is covered. Typed text, drag and drop, and file uploads are not
  masked.
- A masked paste is inserted as plain text, without formatting.
- The AI site's own copy buttons copy the placeholders. Select the text and use
  **Copy with originals restored** instead.
- Automatic masking applies to chat boxes (text areas and rich-text editors),
  not to single-line inputs such as login fields.

## Development

The extension has no build step and no runtime dependencies. Tests use the
Node.js built-in test runner (tested with Node.js 22):

```sh
npm test
```

Lint the extension and build a ZIP package with Mozilla's
[web-ext](https://github.com/mozilla/web-ext) tool:

```sh
npx web-ext lint --source-dir src
npx web-ext build --source-dir src
```

`web-ext lint` reports one expected warning: Firefox ignores
`background.service_worker` (Chromium uses it, Firefox and Safari use
`background.scripts`).

The PNG icons in `src/icons` are rendered from `assets/icon.svg`:

```sh
for size in 16 32 48 96 128; do
  inkscape assets/icon.svg --export-type=png --export-width=$size --export-height=$size \
    --export-filename=src/icons/icon-$size.png
done
```

## License

GNU General Public License v3.0. See [LICENSE](LICENSE).
