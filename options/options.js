// Settings behavior: loads and saves both modes, renders website rows, and displays Chrome shortcuts.
const modeInputs = [...document.querySelectorAll('input[name="mode-picker"]')];
const entriesHost = document.getElementById("site-entries");
const status = document.getElementById("status");
const commandNames = Array.from({ length: 10 }, (_, index) => `site-${index + 1}`);
let currentMode = "direct";
let draftDirect = [];
let draftPicker = [];
let savedState = null;
let shortcutsByCommand = new Map();

function readEditor(mode = currentMode, includeIncomplete = false) {
    return [...entriesHost.querySelectorAll(".tfh-entry")].map((row) => mode === "direct"
        ? { command: row.querySelector("select[name=command]").value, url: row.querySelector("input[name=url]").value.trim() }
        : { shortcut: row.querySelector("input[name=shortcut]").value.trim(), url: row.querySelector("input[name=url]").value.trim() })
        .filter((entry) => includeIncomplete || (entry.url && (mode === "direct" ? entry.command : entry.shortcut)));
}

function renderEditor(mode, entries) {
    currentMode = mode;
    modeInputs.forEach((input) => { input.checked = input.value === mode; });
    entriesHost.replaceChildren();
    document.getElementById("direct-help").hidden = mode !== "direct";
    document.getElementById("picker-help").hidden = mode !== "picker";
    for (const value of entries) {
        const template = document.getElementById(mode === "direct" ? "direct-entry-template" : "picker-entry-template");
        const row = template.content.firstElementChild.cloneNode(true);
        const urlInput = row.querySelector("input[name=url]");
        urlInput.value = value.url || "";
        if (mode === "direct") {
            const select = row.querySelector("select[name=command]");
            for (const [index, command] of commandNames.entries()) {
                const option = document.createElement("option");
                option.value = command;
                option.textContent = `Website ${index + 1}`;
                select.appendChild(option);
            }
            select.value = value.command;
            row.querySelector(".tfh-shortcut-value").textContent = shortcutsByCommand.get(value.command) || "Unassigned";
            select.addEventListener("change", () => {
                row.querySelector(".tfh-shortcut-value").textContent = shortcutsByCommand.get(select.value) || "Unassigned";
                detectChanges();
            });
        } else {
            const shortcutInput = row.querySelector("input[name=shortcut]");
            shortcutInput.value = value.shortcut || "";
            shortcutInput.addEventListener("input", detectChanges);
        }
        urlInput.addEventListener("input", detectChanges);
        row.querySelector("button[name=remove]").addEventListener("click", () => {
            row.remove();
            detectChanges();
        });
        entriesHost.appendChild(row);
    }
    detectChanges();
}

function stateSnapshot() {
    return JSON.stringify({ mode: currentMode, direct: draftDirect, picker: draftPicker });
}

async function refreshCommandShortcuts() {
    const commands = await chrome.commands.getAll();
    shortcutsByCommand = new Map(commands.map((command) => [command.name, command.shortcut]));
    document.getElementById("launcher-shortcut-value").textContent = shortcutsByCommand.get("jump") || "Not assigned";
    entriesHost.querySelectorAll(".tfh-entry").forEach((row) => {
        const command = row.querySelector("select[name=command]")?.value;
        const shortcutLabel = row.querySelector(".tfh-shortcut-value");
        if (command && shortcutLabel) shortcutLabel.textContent = shortcutsByCommand.get(command) || "Unassigned";
    });
}

function detectChanges() {
    if (!savedState) return;
    const button = document.getElementById("save");
    const editorChanged = JSON.stringify(readEditor()) !== JSON.stringify(currentMode === "direct" ? draftDirect : draftPicker);
    const modeChanged = currentMode !== savedState.mode;
    button.classList.toggle("tfh-primary", editorChanged || modeChanged || stateSnapshot() !== JSON.stringify(savedState));
}

modeInputs.forEach((modeInput) => modeInput.addEventListener("change", () => {
    if (!modeInput.checked) return;
    if (currentMode === "direct") draftDirect = readEditor();
    else draftPicker = readEditor();
    const nextMode = modeInput.value;
    renderEditor(nextMode, nextMode === "direct" ? draftDirect : draftPicker);
}));

document.getElementById("add-site").addEventListener("click", () => {
    const entries = readEditor(currentMode, true);
    if (currentMode === "direct") {
        const used = new Set([...entries.map((item) => item.command)]);
        const free = commandNames.find((command) => !used.has(command));
        if (!free) {
            status.textContent = "All 10 website shortcut slots are in use.";
            return;
        }
        entries.push({ command: free, url: "" });
    } else {
        entries.push({ shortcut: "", url: "" });
    }
    status.textContent = "";
    renderEditor(currentMode, entries);
});

document.getElementById("save").addEventListener("click", async () => {
    const activeEntries = readEditor();
    if (currentMode === "direct") draftDirect = activeEntries;
    else draftPicker = activeEntries;

    if (new Set(draftDirect.map((item) => item.command)).size !== draftDirect.length) {
        status.textContent = "Each direct website needs a different command slot.";
        return;
    }
    const pickerKeys = draftPicker.map((item) => item.shortcut.toLocaleUpperCase());
    if (new Set(pickerKeys).size !== pickerKeys.length) {
        status.textContent = "Each picker website needs a different key.";
        return;
    }
    await chrome.storage.sync.set({ mode: currentMode, hotkeys: draftDirect, pickerHotkeys: draftPicker });
    savedState = { mode: currentMode, direct: structuredClone(draftDirect), picker: structuredClone(draftPicker) };
    status.textContent = "Settings saved.";
    detectChanges();
});

document.getElementById("cancel").addEventListener("click", () => {
    if (!savedState) return;
    draftDirect = structuredClone(savedState.direct);
    draftPicker = structuredClone(savedState.picker);
    status.textContent = "Unsaved changes discarded.";
    renderEditor(savedState.mode, savedState.mode === "direct" ? draftDirect : draftPicker);
});

async function loadSettings() {
    const [{ mode, hotkeys = [], pickerHotkeys }, commands] = await Promise.all([
        chrome.storage.sync.get(["mode", "hotkeys", "pickerHotkeys"]),
        chrome.commands.getAll()
    ]);
    shortcutsByCommand = new Map(commands.map((command) => [command.name, command.shortcut]));
    document.getElementById("launcher-shortcut-value").textContent = shortcutsByCommand.get("jump") || "Not assigned";
    draftDirect = hotkeys.filter((item) => item.command && item.url).map(({ command, url }) => ({ command, url }));
    draftPicker = Array.isArray(pickerHotkeys)
        ? pickerHotkeys.filter((item) => item.url && item.shortcut).map(({ shortcut, url }) => ({ shortcut, url }))
        : hotkeys.filter((item) => item.shortcut && item.url).map(({ shortcut, url }) => ({ shortcut, url }));
    currentMode = mode || (draftPicker.length && !draftDirect.length ? "picker" : "direct");
    savedState = { mode: currentMode, direct: structuredClone(draftDirect), picker: structuredClone(draftPicker) };
    renderEditor(currentMode, currentMode === "direct" ? draftDirect : draftPicker);
}

document.querySelectorAll("[data-open-shortcuts]").forEach((link) => {
    link.addEventListener("click", (event) => {
        event.preventDefault();
        chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
    });
});

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshCommandShortcuts();
});

loadSettings();
