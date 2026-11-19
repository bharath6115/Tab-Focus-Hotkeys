# Tab Focus Hotkeys


Tab Focus Hotkeys switches to frequently used websites. Choose direct website shortcuts or the Tab Launcher workflow in settings.

## How it works

The service worker listens for Chrome commands and messages from the picker. It checks the selected mode, reads the corresponding saved website assignment, and focuses a matching tab or opens the URL.

```mermaid
flowchart TD
    A[Chrome command shortcut] --> B[Service worker receives command]
    B --> C{Selected mode?}
    C -->|Website hotkeys| D[Site command identifies website]
    D --> E[Read URL from direct website list]
    E --> H[Find matching open tab]
    H --> I{Tab found?}
    I -->|Yes| J[Activate tab and focus its window]
    I -->|No| K[Open website in a new tab]
    C -->|Tab Launcher| L[Launcher command opens picker popup]
    L --> M[User presses configured letter]
    M --> N[Picker sends URL to service worker]
    N --> H
```

In **Website hotkeys** mode, assign a Chrome command shortcut to each website. The command focuses an open matching tab or opens the URL in a new tab.

In **Tab Launcher** mode, press the Tab Launcher shortcut (suggested as **Alt+J**) and then the configured single letter. Press **Escape** to close the picker.

Press **Escape** to close the prompt. If a letter is not configured, the prompt displays “Not Found.”

## Configure shortcuts

1. Open the extension options and choose a shortcut mode.
2. Add websites and save. Each mode keeps its own saved list.
3. In Website hotkeys mode, set each command's key combination in `chrome://extensions/shortcuts`. Chrome does not let extensions set arbitrary global shortcuts from their options page.
4. In Tab Launcher mode, assign a single letter per website and set the Tab Launcher command in Chrome's shortcut settings.

For example, in picker mode configure `G` with `https://mail.google.com`. In direct mode, assign a Chrome shortcut to the Gmail command instead.

## Installation

This repository has no build step. To load it locally in Chrome:

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this repository folder.

## Repository files

- `manifest.json` is Chrome's extension entry point. It declares the service worker, commands, permissions, toolbar action, and settings page. JSON does not support comments, so this README documents its role.
- `background/service-worker.js` is the Manifest V3 service worker. It listens for Chrome commands and messages, then focuses a matching tab or opens the requested site.
- `options/index.html` defines the settings page structure and controls.
- `options/options.css` styles the settings page, including its responsive two-pane layout.
- `options/options.js` loads and saves both shortcut modes, builds website rows, and displays assigned Chrome shortcuts.
- `picker/index.html` and `picker/picker.css` define and style the Tab Launcher popup.
- `picker/picker.js` reads the selected letter and sends its website URL to the service worker.
- `assets/icon128.png` is the manifest icon. `assets/icon256.png` and `assets/icon512.png` provide sharper settings-header artwork on high-density displays; `assets/icon1024.png` is the full-resolution source artwork.

## Permissions

The extension requests `tabs` and `storage` permissions. It also declares HTTP and HTTPS host permissions so it can find tabs matching configured web addresses. Shortcut entries are stored using `chrome.storage.sync` and can sync with the signed-in Chrome profile.

## Notes

- The suggested global shortcut is **Alt+J**, but Chrome settings or platform conflicts may change its actual assignment.
- The Tab Launcher uses a single letter to select a website.
- URL matching is based on the configured URL and its paths, with an additional `www.` match. Enter a site origin such as `https://example.com` for broad matching across that site's paths.

## TODO

- Cycle through matching tabs when multiple matches exist and the active window already contains one of them.
- Add import/export for all user settings, including both shortcut modes and their website assignments.
