const modeInputs = [...document.querySelectorAll('input[name="mode"]')];
const keyInput = document.getElementById("site-key");
const commandSelect = document.getElementById("site-command");
const status = document.getElementById("status");
const commands = Array.from({ length: 10 }, (_, i) => `site-${i + 1}`);
let mode = "direct";
let currentTab = null;
let directSites = [];
let pickerSites = [];
function hostLabel(url) { try { return new URL(url).hostname; } catch { return url; } }

function render() {
    modeInputs.forEach((input) => { input.checked = input.value === mode; });
    document.getElementById("add-section").hidden = mode === "hybrid";
    document.getElementById("key-field").hidden = mode === "direct";
    document.getElementById("command-field").hidden = mode === "picker";
    document.getElementById("key-label").textContent = "Launcher key";
    const used = new Set(directSites.map((site) => site.command));
    commandSelect.replaceChildren();
    commands.filter((command) => !used.has(command)).forEach((command) => { const option = document.createElement("option"); option.value = command; option.textContent = `Website ${command.slice(5)}`; commandSelect.append(option); });
    document.getElementById("add-site").disabled = !currentTab?.url || ((mode === "direct" || mode === "hybrid") && !commandSelect.options.length);
}

async function saveSites() { await chrome.storage.sync.set({ hotkeys: directSites, pickerHotkeys: pickerSites }); }

modeInputs.forEach((input) => input.addEventListener("change", async () => {
    if (!input.checked) return;
    mode = input.value;
    await chrome.storage.sync.set({ mode });
    status.textContent = `${mode === "direct" ? "Website hotkeys" : mode === "picker" ? "Tab Launcher" : "Hybrid"} mode is on.`;
    render();
}));

document.getElementById("add-site").addEventListener("click", async () => {
    status.textContent = "";
    if (!currentTab?.url || !/^https?:\/\//i.test(currentTab.url)) { status.textContent = "This page cannot be added."; return; }
    let shortcut = "";
    if (mode === "picker" || mode === "hybrid") {
        shortcut = keyInput.value.trim().toLocaleUpperCase();
        if (!/^[a-z0-9]$/i.test(shortcut)) { status.textContent = "Enter one letter or number for this site."; keyInput.focus(); return; }
        if (pickerSites.some((site) => site.shortcut.toLocaleUpperCase() === shortcut)) { status.textContent = `The ${shortcut} key is already assigned.`; keyInput.focus(); return; }
    }
    if (mode === "direct" || mode === "hybrid") {
        const command = commandSelect.value;
        if (!command) { status.textContent = "All 10 website slots are in use."; return; }
        directSites.push({ command, url: currentTab.url, matchBehavior: "cycle" });
    }
    if (mode === "picker" || mode === "hybrid") {
        pickerSites.push({ shortcut, url: currentTab.url, matchBehavior: "cycle" });
    }
    await saveSites();
    status.textContent = "Website added.";
    keyInput.value = "";
    render();
});

document.getElementById("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
document.getElementById("shortcut-link").addEventListener("click", (event) => { event.preventDefault(); chrome.tabs.create({ url: "chrome://extensions/shortcuts" }); });

async function init() {
    const [stored, tabs] = await Promise.all([chrome.storage.sync.get(["mode", "hotkeys", "pickerHotkeys"]), chrome.tabs.query({ active: true, currentWindow: true })]);
    mode = stored.mode || "direct";
    directSites = (stored.hotkeys || []).filter((site) => site.command && site.url).map(({ command, url, matchBehavior }) => ({ command, url, matchBehavior: matchBehavior === "first" ? "first" : "cycle" }));
    pickerSites = Array.isArray(stored.pickerHotkeys)
        ? stored.pickerHotkeys.filter((site) => site.shortcut && site.url).map(({ shortcut, url, matchBehavior }) => ({ shortcut, url, matchBehavior: matchBehavior === "first" ? "first" : "cycle" }))
        : (stored.hotkeys || []).filter((site) => site.shortcut && site.url).map(({ shortcut, url, matchBehavior }) => ({ shortcut, url, matchBehavior: matchBehavior === "first" ? "first" : "cycle" }));
    currentTab = tabs[0] || null;
    const label = document.getElementById("current-site");
    if (currentTab?.url && /^https?:\/\//i.test(currentTab.url)) { label.textContent = currentTab.title || hostLabel(currentTab.url); label.title = currentTab.url; }
    else { label.textContent = "This page cannot be added"; document.getElementById("add-site").disabled = true; }
    render();
}

init().catch((error) => { status.textContent = error.message || "Could not load settings."; });
