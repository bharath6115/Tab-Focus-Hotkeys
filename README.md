# Tab Focus Hotkeys

Tab Focus Hotkeys opens frequently used websites or switches to a matching tab. Choose between **Website hotkeys** and **Tab Launcher** mode in the extension popup or settings page. Each mode has its own saved website list.

## How it works

In Website hotkeys mode, each website is assigned one of ten Chrome command slots. In Tab Launcher mode, a Chrome command opens the launcher, where a letter or number selects a website. The service worker then activates a matching tab or opens the configured URL in a new tab.

```mermaid
flowchart TD
    A[Chrome shortcut] --> B[Service worker checks selected mode]
    B -->|Website hotkeys| C[Site command selects saved URL]
    C --> E[Find matching tab]
    B -->|Tab Launcher| D[Open or focus launcher]
    D --> F[Press assigned letter or number]
    F --> G[Picker sends saved URL]
    G --> E
    E --> H{Matching tab found?}
    H -->|Yes| I[Activate tab and focus its window]
    H -->|No| J[Open URL in a new tab]
```

The Tab Launcher command is suggested as **Alt+Shift+J**. Chrome or your operating system may assign a different shortcut. The launcher closes after a selection; press **Escape** to close it without selecting. If a key has no website assigned, it displays “Not Found.”

Matching checks the configured URL and paths below it, plus the equivalent URL with `www.` added to the hostname. For broad matching across a site, configure its origin, such as `https://example.com`.

## Configure shortcuts

1. Open the extension popup from Chrome's toolbar to switch modes and quickly add the current website. In Website hotkeys mode, choose a free command slot; in Tab Launcher mode, enter one letter or number.
2. Open **Settings** to edit either website list, assign command slots or launcher keys, and save changes. Website lists are kept separately for each mode.
3. In Website hotkeys mode, assign a key combination to each website command in `chrome://extensions/shortcuts`. In Tab Launcher mode, assign a key combination to the **Open Tab Launcher** command there. Chrome manages these command shortcuts.
4. Use **Export** and **Import** in Settings to back up or load the mode, website lists, and shortcut mapping information. After importing, review the settings and choose **Save settings**. Chrome requires shortcut combinations to be assigned in its shortcuts page; importing does not apply those assignments.

Website URLs must use HTTP or HTTPS. For example, assign `G` to `https://mail.google.com` in Tab Launcher mode, or assign a Chrome shortcut to that website's command slot in Website hotkeys mode.

## Installation

There is no build step. To load the extension locally in Chrome:

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this repository folder.

## Repository files

- `manifest.json` declares the Manifest V3 service worker, commands, permissions, toolbar popup, and settings page.
- `background/service-worker.js` handles commands and picker requests, finds matching tabs, and opens requested websites.
- `popup/` contains the toolbar popup for choosing a mode and adding the current website.
- `options/` contains the settings page for managing both website lists, Chrome command assignments, and import/export.
- `picker/` contains the Tab Launcher window and its key handling.
- `assets/icon128.png` and `assets/icon256.png` are declared as extension icons. The settings page and launcher also use `icon256.png` and `icon512.png` for high-density displays; `icon1024.png` is the source artwork.

## Permissions and storage

The extension requests the `tabs` and `storage` permissions and declares HTTP and HTTPS host permissions to find matching tabs. Settings are stored with `chrome.storage.sync` and can sync with the signed-in Chrome profile.

## TODO

- Add an option for each website to match the first tab or cycle through matches when multiple matching tabs are open.
- Add a global option or per-website setting to open websites in a private or regular window by default.
