// MV3 service worker: routes Chrome keyboard commands and launcher requests to saved sites.
/** The `site-1` through `site-10` command names declared in manifest.json. */
const SITE_COMMANDS = new Set(Array.from({ length: 10 }, (_, index) => `site-${index + 1}`));
const REQUEST_TIMEOUT_MS = 3000;
let launcherOpenPromise = null;
let settingsCache = null;
let settingsLoadPromise = null;
let settingsRevision = 0;

chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "sync" || (!changes.mode && !changes.hotkeys && !changes.cycleAll)) return;
    settingsRevision += 1;
    settingsCache = null;
});

/**
 * Handle shortcuts assigned on Chrome's extensions/shortcuts page.
 * `jump` opens the Tab Launcher in picker or hybrid mode. A `site-N`
 * command focuses or opens its saved URL in direct or hybrid mode;
 * Chrome decides which key combination invokes each command.
 * @param {string} command Chrome command name from the manifest.
 */
chrome.commands.onCommand.addListener(async (command) => {
    const commandStartedAt = performance.now();
    const timings = createRequestTimings(commandStartedAt);
    try {
        const settings = await getHotkeySettings(timings);
        const { mode = "picker", hotkeys = [], cycleAll = true } = settings;

        if (command === "jump") {
            if (mode === "picker" || mode === "hybrid") {
                await focusOrCreateLauncher(timings);
                logBenchmark({ command, outcome: "launcher-opened", ...timings, totalMs: performance.now() - commandStartedAt });
            }
            return;
        }

        if ((mode !== "direct" && mode !== "hybrid") || !SITE_COMMANDS.has(command)) return;
        const entry = hotkeys.find((hotkey) => hotkey.command === command && hotkey.url);
        if (!entry) return;
        if (entry.incognito === true) {
            const siteActionStartedAt = performance.now();
            await focusOrOpen(entry.url, cycleAll, true, timings);
            timings.siteActionMs = performance.now() - siteActionStartedAt;
            logBenchmark({ command, outcome: "site-activated", ...timings, totalMs: performance.now() - commandStartedAt });
            return;
        }
        const lastFocusedWindow = await measureApi(timings, "getLastFocusedWindow", () =>
            chrome.windows.getLastFocused({ populate: true })
        );
        const focusCheckStartedAt = performance.now();
        const focusRecovery = await focusUnfocusedBrowserWindow(entry.url, timings, lastFocusedWindow, cycleAll);
        timings.focusCheckMs = performance.now() - focusCheckStartedAt;
        if (focusRecovery) {
            logBenchmark({
                command,
                outcome: focusRecovery.siteAction ? "focused-window-and-opened-site" : "focused-window-only",
                ...timings,
                totalMs: performance.now() - commandStartedAt
            });
            return;
        }
        const siteActionStartedAt = performance.now();
        const currentTab = lastFocusedWindow?.tabs?.find((tab) => tab.active);
        await focusOrOpen(entry.url, cycleAll, false, timings, currentTab);
        timings.siteActionMs = performance.now() - siteActionStartedAt;
        logBenchmark({ command, outcome: "site-activated", ...timings, totalMs: performance.now() - commandStartedAt });
    } catch (error) {
        logBenchmark({
            command,
            outcome: error instanceof RequestTimeoutError ? "timed-out" : "error",
            error: error.message,
            ...timings,
            totalMs: performance.now() - commandStartedAt
        });
    }
});

/**
 * If Brave is not focused, restore its most recently used window. When that
 * window is already on the requested site and cycling is off, consume this
 * invocation so it only restores focus.
 * @returns {Promise<{siteAction: boolean}|null>} Recovery result, or null when Brave is already focused.
 */
async function focusUnfocusedBrowserWindow(rawUrl, timings, lastFocused, cycleAll) {
    if (lastFocused?.focused) return null;

    let target = lastFocused?.id !== undefined && lastFocused.id !== chrome.windows.WINDOW_ID_NONE
        ? lastFocused
        : null;
    if (!target) {
        const windows = await measureApi(timings, "getNormalWindows", () =>
            chrome.windows.getAll({ populate: true, windowTypes: ["normal"] })
        );
        target = windows.at(-1);
    }
    if (target?.id === undefined) return null;

    const url = ensureHttp(rawUrl);
    const wwwUrl = url.replace(/^(https?:\/\/)/i, "$1www.");
    const activeTab = target.tabs?.find((tab) => tab.active) || null;
    const matchingTabs = await measureApi(timings, "matchingTabsQuery", () =>
        chrome.tabs.query({ url: [urlPattern(url), urlPattern(wwwUrl)] })
    );
    const activeTabMatches = activeTab && matchingTabs.some((tab) => tab.id === activeTab.id);
    await measureApi(timings, "focusBrowserWindow", () =>
        chrome.windows.update(target.id, { focused: true })
    );
    if (activeTabMatches && !cycleAll) return { siteAction: false };
    await focusOrOpen(rawUrl, cycleAll, false, timings, activeTab, matchingTabs);
    return { siteAction: true };
}

/**
 * Focus the existing Tab Launcher window or create it when none is open.
 * The shared promise prevents duplicate launcher windows from simultaneous
 * invocations of the `jump` command.
 * @returns {Promise<void>}
 */
async function focusOrCreateLauncher(timings) {
    if (launcherOpenPromise) {
        await measureApi(timings, "waitForLauncher", () => launcherOpenPromise);
        return;
    }

    const launcherUrl = chrome.runtime.getURL("picker/index.html");
    launcherOpenPromise = (async () => {
        const windows = await measureApi(timings, "launcherWindowsQuery", () =>
            chrome.windows.getAll({ populate: true })
        );
        const existingWindow = windows.find((window) =>
            window.tabs?.some((tab) => tab.url === launcherUrl || tab.pendingUrl === launcherUrl)
        );

        if (existingWindow) {
            const launcherTab = existingWindow.tabs.find((tab) => tab.url === launcherUrl || tab.pendingUrl === launcherUrl);
            if (launcherTab?.id !== undefined) {
                await measureApi(timings, "activateLauncherTab", () => chrome.tabs.update(launcherTab.id, { active: true }));
            }
            await measureApi(timings, "focusLauncherWindow", () => chrome.windows.update(existingWindow.id, { focused: true }));
            return;
        }

        await measureApi(timings, "createLauncherWindow", () =>
            chrome.windows.create({ url: launcherUrl, type: "popup", width: 400, height: 200 })
        );
    })();

    try {
        await launcherOpenPromise;
    } finally {
        launcherOpenPromise = null;
    }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (!request?.url) return false;
    const startedAt = performance.now();
    const timings = createRequestTimings(startedAt);
    getHotkeySettings(timings).then((settings) => focusOrOpen(request.url, settings.cycleAll !== false, request.incognito === true, timings))
        .then(() => {
            logBenchmark({
                command: "picker-selection",
                outcome: "site-activated",
                ...timings,
                totalMs: performance.now() - startedAt
            });
            sendResponse({ status: "ok" });
        })
        .catch((error) => {
            logBenchmark({ command: "picker-selection", outcome: error instanceof RequestTimeoutError ? "timed-out" : "error", error: error.message, ...timings, totalMs: performance.now() - startedAt });
            sendResponse({ status: "error", message: error.message });
        });
    return true;
});

/**
 * Activate an open tab matching a saved URL, or create a tab and bring browser into focus when no match exists.
 * @param {string} rawUrl Configured website URL.
 * @returns {Promise<void>}
 */
async function focusOrOpen(rawUrl, cycleAll = true, incognito = false, timings = {}, knownActiveTab = null, knownMatchingTabs = null) {
    const url = ensureHttp(rawUrl);
    const wwwUrl = url.replace(/^(https?:\/\/)/i, "$1www.");
    const queriedTabs = knownMatchingTabs ?? await measureApi(timings, "matchingTabsQuery", () =>
        chrome.tabs.query({})
    );
    const tabs = queriedTabs.filter((tab) =>
        [url, wwwUrl].some((baseUrl) => isWithinConfiguredUrl(tab.url || tab.pendingUrl, baseUrl))
    );
    let currentTabs = knownActiveTab ? [knownActiveTab] : [];
    if (cycleAll && !knownActiveTab) {
        const lastFocusedWindow = await measureApi(timings, "activeTabWindowQuery", () =>
            chrome.windows.getLastFocused({ populate: true, windowTypes: ["normal"] })
        );
        currentTabs = lastFocusedWindow?.tabs?.filter((tab) => tab.active) || [];
    }

    if (tabs.length) {
        // There is one active tab per browser window. Use the focused window so
        // the active match reflects the tab the user just cycled to.
        const activeMatchIndex = tabs.findIndex((tab) => tab.id === currentTabs[0]?.id);
        const nextIndex = cycleAll && activeMatchIndex >= 0
            ? (activeMatchIndex + 1) % tabs.length
            : 0;
        const selected = tabs[nextIndex];
        await measureApi(timings, "activateTab", () => chrome.tabs.update(selected.id, { active: true }));
        if (selected.windowId !== currentTabs[0]?.windowId) {
            await measureApi(timings, "focusTargetWindow", () =>
                chrome.windows.update(selected.windowId, { focused: true })
            );
        }
        timings.matchCount = tabs.length;
    } else {
        if (incognito) {
            try {
                const newWindow = await measureApi(timings, "createIncognitoWindow", () =>
                    chrome.windows.create({ url, incognito: true, focused: true })
                );
                timings.matchCount = 0;
                return newWindow;
            } catch (error) {
                if (/incognito|private/i.test(error.message || "")) {
                    throw new Error("Enable ‘Allow in incognito’ for Tab Focus Hotkeys in chrome://extensions, then try again.");
                }
                throw error;
            }
        }
        const newTab = await measureApi(timings, "createTab", () => chrome.tabs.create({ url, active: true }));
        // Creating an active tab does not focus its browser window.
        await measureApi(timings, "focusCreatedTabWindow", () =>
            chrome.windows.update(newTab.windowId, { focused: true })
        );
        timings.matchCount = 0;
    }
}

/** Match a configured HTTP(S) URL and its descendant paths. */
function isWithinConfiguredUrl(candidateUrl, baseUrl) {
    if (!candidateUrl) return false;
    try {
        const candidate = new URL(candidateUrl);
        const base = new URL(baseUrl);
        const basePath = base.pathname.replace(/\/$/, "") || "/";
        return candidate.origin === base.origin &&
            (candidate.pathname === basePath || candidate.pathname.startsWith(`${basePath === "/" ? "" : basePath}/`));
    } catch {
        return false;
    }
}

/** Measure one Chrome API call without logging URLs or other site data. */
async function measureApi(timings, name, operation) {
    const startedAt = performance.now();
    const remainingMs = timings.deadlineAt - startedAt;
    if (remainingMs <= 0) throw new RequestTimeoutError();
    let timer;
    try {
        return await Promise.race([
            Promise.resolve().then(operation),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new RequestTimeoutError()), remainingMs);
            })
        ]);
    } finally {
        clearTimeout(timer);
        timings[`${name}Ms`] = performance.now() - startedAt;
    }
}

class RequestTimeoutError extends Error {
    constructor() {
        super(`Request exceeded ${REQUEST_TIMEOUT_MS} ms.`);
        this.name = "RequestTimeoutError";
    }
}

function createRequestTimings(startedAt) {
    const timings = {};
    Object.defineProperty(timings, "deadlineAt", { value: startedAt + REQUEST_TIMEOUT_MS });
    return timings;
}

function logBenchmark(record) {
    console.info("[Tab Focus Hotkeys benchmark]", JSON.stringify(record));
}

/** Read hotkey settings once per service-worker lifetime and refresh on storage changes. */
async function getHotkeySettings(timings) {
    if (settingsCache) {
        timings.settingsCacheHit = true;
        return settingsCache;
    }
    timings.settingsCacheHit = false;
    while (!settingsCache) {
        if (!settingsLoadPromise) {
            const revision = settingsRevision;
            settingsLoadPromise = chrome.storage.sync.get(["mode", "hotkeys", "cycleAll"])
                .then((stored) => {
                    if (revision === settingsRevision) {
                        settingsCache = {
                            mode: stored.mode || "picker",
                            hotkeys: Array.isArray(stored.hotkeys) ? stored.hotkeys : [],
                            cycleAll: stored.cycleAll !== false
                        };
                    }
                })
                .finally(() => { settingsLoadPromise = null; });
        }
        await measureApi(timings, "storageGet", () => settingsLoadPromise);
    }
    return settingsCache;
}

/** Add HTTPS when a configured URL does not include an HTTP scheme. */
function ensureHttp(url) {
    return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

/** Build a Chrome match pattern that includes paths below the supplied URL. */
function urlPattern(url) {
    return `${url.replace(/\/$/, "")}/*`;
}
