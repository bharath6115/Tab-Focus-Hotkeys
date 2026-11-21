// MV3 service worker: routes Chrome keyboard commands and launcher requests to saved sites.
/** The `site-1` through `site-10` command names declared in manifest.json. */
const SITE_COMMANDS = new Set(Array.from({ length: 10 }, (_, index) => `site-${index + 1}`));
let launcherOpenPromise = null;

/**
 * Handle shortcuts assigned on Chrome's extensions/shortcuts page.
 * `jump` opens the Tab Launcher only while picker mode is active. A `site-N`
 * command focuses or opens its saved URL only while direct mode is active;
 * Chrome decides which key combination invokes each command.
 * @param {string} command Chrome command name from the manifest.
 */
chrome.commands.onCommand.addListener(async (command) => {
    const { mode = "picker", hotkeys = [] } = await chrome.storage.sync.get(["mode", "hotkeys"]);

    if (command === "jump") {
        if (mode === "picker") {
            await focusOrCreateLauncher();
        }
        return;
    }

    if (mode !== "direct" || !SITE_COMMANDS.has(command)) return;
    const entry = hotkeys.find((hotkey) => hotkey.command === command && hotkey.url);
    if (entry) await focusOrOpen(entry.url);
});

/**
 * Focus the existing Tab Launcher window or create it when none is open.
 * The shared promise prevents duplicate launcher windows from simultaneous
 * invocations of the `jump` command.
 * @returns {Promise<void>}
 */
async function focusOrCreateLauncher() {
    if (launcherOpenPromise) {
        await launcherOpenPromise;
        return;
    }

    const launcherUrl = chrome.runtime.getURL("picker/index.html");
    launcherOpenPromise = (async () => {
        const windows = await chrome.windows.getAll({ populate: true });
        const existingWindow = windows.find((window) =>
            window.tabs?.some((tab) => tab.url === launcherUrl || tab.pendingUrl === launcherUrl)
        );

        if (existingWindow) {
            const launcherTab = existingWindow.tabs.find((tab) => tab.url === launcherUrl || tab.pendingUrl === launcherUrl);
            if (launcherTab?.id !== undefined) await chrome.tabs.update(launcherTab.id, { active: true });
            await chrome.windows.update(existingWindow.id, { focused: true });
            return;
        }

        await chrome.windows.create({ url: launcherUrl, type: "popup", width: 400, height: 200 });
    })();

    try {
        await launcherOpenPromise;
    } finally {
        launcherOpenPromise = null;
    }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (!request?.url) return false;
    focusOrOpen(request.url)
        .then(() => sendResponse({ status: "ok" }))
        .catch((error) => sendResponse({ status: "error", message: error.message }));
    return true;
});

/**
 * Activate an open tab matching a saved URL, or create a tab and bring browser into focus when no match exists.
 * @param {string} rawUrl Configured website URL.
 * @returns {Promise<void>}
 */
async function focusOrOpen(rawUrl) {
    const url = ensureHttp(rawUrl);
    const wwwUrl = url.replace(/^(https?:\/\/)/i, "$1www.");
    const tabs = await chrome.tabs.query({ url: [urlPattern(url), urlPattern(wwwUrl)] });

    if (tabs.length) {
        await chrome.tabs.update(tabs[0].id, { active: true });
        await chrome.windows.update(tabs[0].windowId, { focused: true });
    } else {
        const newTab = await chrome.tabs.create({ url, active: true });
        // Creating an active tab does not focus its browser window.
        await chrome.windows.update(newTab.windowId, { focused: true });
    }
}

/** Add HTTPS when a configured URL does not include an HTTP scheme. */
function ensureHttp(url) {
    return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

/** Build a Chrome match pattern that includes paths below the supplied URL. */
function urlPattern(url) {
    return `${url.replace(/\/$/, "")}/*`;
}
