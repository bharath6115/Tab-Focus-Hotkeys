// MV3 service worker: handles extension commands, opens settings, and focuses or opens configured sites.
const SITE_COMMANDS = new Set(Array.from({ length: 10 }, (_, index) => `site-${index + 1}`));
let launcherOpenPromise = null;

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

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

async function focusOrOpen(rawUrl) {
    const url = ensureHttp(rawUrl);
    const wwwUrl = url.replace(/^(https?:\/\/)/i, "$1www.");
    const tabs = await chrome.tabs.query({ url: [urlPattern(url), urlPattern(wwwUrl)] });

    if (tabs.length) {
        await chrome.tabs.update(tabs[0].id, { active: true });
        await chrome.windows.update(tabs[0].windowId, { focused: true });
    } else {
        await chrome.tabs.create({ url });
    }
}

function ensureHttp(url) {
    return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

function urlPattern(url) {
    return `${url.replace(/\/$/, "")}/*`;
}
