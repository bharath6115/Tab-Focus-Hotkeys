# Tab Focus Hotkeys

**Tab Focus Hotkeys** is a Chrome extension for opening frequently used websites or switching to existing tabs using keyboard shortcuts.

Choose between **Website Hotkeys**, **Tab Launcher**, or **Hybrid** mode. Hybrid enables both systems with separate website lists.

## Table of Contents

- [Key Features](#key-features)
- [Screenshots](#screenshots)
- [How It Works](#how-it-works)
- [Configuration](#configuration)
- [Installation](#installation)
- [Repository Structure](#repository-structure)
- [Developer Notes](#developer-notes)
- [Permissions and Storage](#permissions-and-storage)
- [TODO](#todo)

## Key Features

- **Website Hotkeys:** Assign websites to one of ten Chrome command slots.
- **Tab Launcher:** Open a launcher and select websites using assigned letters or numbers.
- **Hybrid Mode:** Use both shortcut systems simultaneously.
- **Smart Tab Matching:** Find existing tabs, including nested paths and `www.` equivalents. Open a new tab if no match exists.
- **Tab Cycling:** Use a global setting to focus the first matching tab or cycle through matches.
- **Incognito Websites:** Choose whether to use an incognito window when no matching tab is already open.
- **Import/Export:** Back up and restore modes, website lists, and shortcut mappings.

## Screenshots

### Extension Popup

![Extension popup](docs/screenshots/popup.png)

### Settings

![Extension settings](docs/screenshots/settings.png)

### Tab Launcher

![Tab Launcher](docs/screenshots/launcher.png)

## How It Works

### Operating Modes

| Mode | Description |
| :--- | :--- |
| **Website Hotkeys** | Assign websites to Chrome command slots. |
| **Tab Launcher** | Open a launcher and select a website using its assigned key. |
| **Hybrid** | Enable both systems with separate website lists. |

### Shortcut Workflow

```mermaid
flowchart TD
    A[Chrome shortcut] --> B[Check selected mode]
    B -->|Website Hotkeys / Hybrid| C[Select saved URL]
    C --> E[Find matching tab]
    B -->|Tab Launcher / Hybrid| D[Open launcher]
    D --> F[Press assigned key]
    F --> G[Send selected URL]
    G --> E
    E --> H{Match found?}
    H -->|Yes| I[Activate or cycle matching tab]
    H -->|No| J[Open URL in new tab]
```

Matching checks the configured URL, paths beneath it, and its `www.` equivalent. For broad matching, configure the website's origin (e.g. `https://example.com`).

The Tab Launcher shortcut is suggested as **Alt + Shift + J**. Chrome or your operating system may assign a different combination. Press `Escape` to close the launcher. Unassigned keys display `Not Found`.

## Configuration

### Extension Popup

Use the popup to:

- Switch between operating modes.
- Add the currently active website.
- Assign a command slot or launcher key.

### Settings Page

Manage website lists, shortcut assignments, the global tab-cycling toggle, and per-website incognito behavior. Changes take effect after selecting **Save settings**. To open websites in incognito, enable **Allow in incognito** for the extension in Chrome's extension settings.

### Chrome Shortcuts

Open `chrome://extensions/shortcuts` to assign keyboard combinations:

- Website Hotkeys: Assign shortcuts to individual website commands.
- Tab Launcher: Assign a shortcut to **Open Tab Launcher**.

Chrome manages these shortcuts separately from extension settings.

### Import and Export

Use **Export** and **Import** to back up or restore the operating mode, website lists, and shortcut mapping information.

After importing, review the configuration and select **Save settings**. Chrome shortcut combinations must still be assigned through its shortcuts page.

Website URLs must use HTTP or HTTPS.

Example Tab Launcher assignment:

```text
G → https://mail.google.com
```

## Installation

1. Clone the repository to your local machine using
```
git clone https://github.com/bharath6115/Tab-Focus-Hotkeys
```
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Select the cloned repository folder containing `manifest.json`.

## Repository Structure

```text
Tab-Focus-Hotkeys/
|-- manifest.json                 # Extension configuration
|-- background/
|   `-- service-worker.js         # Commands and tab matching
|-- popup/                        # Toolbar popup
|-- options/                      # Settings and import/export
|-- picker/                       # Tab Launcher
|-- docs/
|   `-- screenshots/              # Screenshots
`-- assets/                       # Extension icons
```

## Developer Notes

- The service worker caches `mode` and `hotkeys` for its lifetime and invalidates the cache when the corresponding storage keys change.
- Website commands retrieve the focused window and settings concurrently.
- Matching tabs include regular and incognito windows for the configured URL and its `www.` equivalent. The per-website Incognito option applies only when no matching tab is open.
- The active-tab query is only needed when cycling is enabled and the current tab is not already available.
- Each shortcut or launcher selection has a **3-second deadline**. On timeout, subsequent API calls are skipped and a `timed-out` outcome is logged. Already-running Chrome API calls cannot be cancelled.
- Benchmark logging uses the `[Tab Focus Hotkeys benchmark]` prefix and records individual API timings and total command handling time.

### Chrome APIs

| API call | What it returns and why it is used |
| --- | --- |
| `chrome.windows.getLastFocused({ populate: true })` | The most recently focused browser window, its tabs, and whether it currently has focus. Used by website commands to decide whether to restore focus and perform the site action. |
| `chrome.windows.getAll({ populate: true, windowTypes: ["normal"] })` | Fallback list of normal windows if `getLastFocused` does not return a usable window. |
| `chrome.tabs.query({ url: [pattern, wwwPattern] })` | All open tabs matching the configured URL or its `www.` equivalent. The service worker selects from this list or opens the configured URL if it is empty. During focus recovery, this result is reused for the site action. |
| `chrome.windows.getLastFocused({ populate: true, windowTypes: ["normal"] })` | The active tab in the last-focused browser window, excluding popup windows such as the Tab Launcher. Used to find the current position in the all-window match list when cycling is enabled. It is skipped for first-match behavior. |
| `chrome.tabs.query({ active: true, currentWindow: true })` | The active tab in the popup’s current browser window, so **Add current website** can use the page that is open. |
| `chrome.windows.getAll({ populate: true })` | Used by the launcher to find an already-open Tab Launcher window and focus it instead of creating another one. |

### Benchmark Observations

An informal benchmark in Brave covered 242 shortcut events, with up to five matching tabs.

| Measurement | Median | P90 | Maximum |
| :--- | ---: | ---: | ---: |
| Total command handling | 41 ms | 277 ms | 2,744 ms |
| Matching-tab query | 2 ms | 46 ms | 2,634 ms |
| Tab activation | 19.7 ms | 44 ms | 1,415 ms |

Five-match scenarios had a median handling time of 81 ms and a P90 of 441 ms.

Most operations completed quickly, although occasional Chrome API stalls caused delays exceeding one second. These are local observations, not controlled benchmarks or general performance guarantees. Measurements exclude end-to-end keypress-to-visible-tab latency.

## Permissions and Storage

| Permission | Purpose |
| :--- | :--- |
| `tabs` | Find and activate matching tabs. |
| `storage` | Store extension settings. |
| HTTP/HTTPS host permissions | Match tabs across websites. |

Settings use `chrome.storage.sync` and can synchronize with the signed-in Chrome profile. Incognito access must also be enabled for the extension in Chrome.

## TODO
