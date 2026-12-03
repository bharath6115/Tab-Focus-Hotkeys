// Settings behavior: loads and saves both modes, renders website rows, and displays Chrome shortcuts.
const modeInputs = [...document.querySelectorAll('input[name="mode-picker"]')];
const hybridToggle = document.getElementById("hybrid-mode-toggle");
const entriesHost = document.getElementById("site-entries");
const status = document.getElementById("status");
const cycleAllToggle = document.getElementById("cycle-all-toggle");
const commandNames = Array.from({ length: 10 }, (_, index) => `site-${index + 1}`);
const editorKind = (mode) => mode === "picker" ? "picker" : "direct";
let currentMode = "direct";
let currentEditorMode = "direct";
let draftDirect = [];
let draftPicker = [];
let cycleAll = true;
let savedState = null;
let shortcutsByCommand = new Map();

function readEditor(mode = currentEditorMode, includeIncomplete = false) {
    const kind = editorKind(mode);
    return [...entriesHost.querySelectorAll(".tfh-entry")].map((row) => ({
        ...(kind === "direct" ? { command: row.querySelector("select[name=command]").value } : { shortcut: row.querySelector("input[name=shortcut]").value.trim() }),
        url: row.querySelector("input[name=url]").value.trim(),
        incognito: row.querySelector("input[name=incognito]").checked
    })).filter((entry) => includeIncomplete || (entry.url && (kind === "direct" ? entry.command : entry.shortcut)));
}

function renderEditor(mode, entries) {
    const kind = editorKind(mode);
    currentEditorMode = mode;
    syncModeDisplay();
    entriesHost.replaceChildren();
    document.querySelector(".tfh-assigned-heading").hidden = kind !== "direct";
    entriesHost.classList.toggle("tfh-picker-entries", kind === "picker");
    for (const value of entries) {
        const template = document.getElementById(kind === "direct" ? "direct-entry-template" : "picker-entry-template");
        const row = template.content.firstElementChild.cloneNode(true);
        const urlInput = row.querySelector("input[name=url]");
        urlInput.value = value.url || "";
        row.querySelector("input[name=incognito]").checked = value.incognito === true;
        row.querySelector("input[name=incognito]").addEventListener("change", detectChanges);
        if (kind === "direct") {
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

function syncModeDisplay() {
    hybridToggle.checked = currentMode === "hybrid";
    modeInputs.forEach((input) => {
        input.checked = input.value === currentEditorMode;
        input.closest(".tfh-mode-option").classList.toggle("is-active", currentMode === "hybrid" || input.value === currentMode);
    });
    document.getElementById("direct-help").hidden = currentMode !== "direct";
    document.getElementById("picker-help").hidden = currentMode !== "picker";
    document.getElementById("hybrid-help").hidden = currentMode !== "hybrid";
}

function stateSnapshot() {
    return JSON.stringify({ mode: currentMode, direct: draftDirect, picker: draftPicker, cycleAll });
}

async function refreshCommandShortcuts() {
    const commands = await chrome.commands.getAll();
    shortcutsByCommand = new Map(commands.map((command) => [command.name, command.shortcut]));
    document.getElementById("launcher-shortcut-value").textContent = shortcutsByCommand.get("jump") || "Not assigned";
    document.getElementById("hybrid-launcher-shortcut-value").textContent = shortcutsByCommand.get("jump") || "Not assigned";
    entriesHost.querySelectorAll(".tfh-entry").forEach((row) => {
        const command = row.querySelector("select[name=command]")?.value;
        const shortcutLabel = row.querySelector(".tfh-shortcut-value");
        if (command && shortcutLabel) shortcutLabel.textContent = shortcutsByCommand.get(command) || "Unassigned";
    });
}

function detectChanges() {
    if (!savedState) return;
    const button = document.getElementById("save");
    const editorChanged = JSON.stringify(readEditor()) !== JSON.stringify(editorKind(currentEditorMode) === "direct" ? draftDirect : draftPicker);
    const modeChanged = currentMode !== savedState.mode;
    button.classList.toggle("tfh-primary", editorChanged || modeChanged || cycleAll !== savedState.cycleAll || stateSnapshot() !== JSON.stringify(savedState));
}

cycleAllToggle.addEventListener("change", () => { cycleAll = cycleAllToggle.checked; detectChanges(); });

modeInputs.forEach((modeInput) => modeInput.addEventListener("change", () => {
    if (!modeInput.checked) return;
    if (editorKind(currentEditorMode) === "direct") draftDirect = readEditor();
    else draftPicker = readEditor();
    currentEditorMode = modeInput.value;
    if (currentMode !== "hybrid") currentMode = currentEditorMode;
    renderEditor(currentEditorMode, editorKind(currentEditorMode) === "direct" ? draftDirect : draftPicker);
}));

hybridToggle.addEventListener("change", () => {
    if (editorKind(currentEditorMode) === "direct") draftDirect = readEditor();
    else draftPicker = readEditor();
    currentMode = hybridToggle.checked ? "hybrid" : currentEditorMode;
    syncModeDisplay();
    detectChanges();
});

document.getElementById("add-site").addEventListener("click", () => {
    const entries = readEditor(currentEditorMode, true);
    if (editorKind(currentEditorMode) === "direct") {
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
    renderEditor(currentEditorMode, entries);
});

document.getElementById("save").addEventListener("click", async () => {
    const activeEntries = readEditor(currentEditorMode);
    if (editorKind(currentEditorMode) === "direct") draftDirect = activeEntries;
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
    await chrome.storage.sync.set({ mode: currentMode, hotkeys: draftDirect, pickerHotkeys: draftPicker, cycleAll });
    savedState = { mode: currentMode, direct: structuredClone(draftDirect), picker: structuredClone(draftPicker), cycleAll };
    syncModeDisplay();
    status.textContent = "Settings saved.";
    detectChanges();
});

document.getElementById("cancel").addEventListener("click", () => {
    if (!savedState) return;
    draftDirect = structuredClone(savedState.direct);
    draftPicker = structuredClone(savedState.picker);
    currentMode = savedState.mode;
    cycleAll = savedState.cycleAll;
    cycleAllToggle.checked = cycleAll;
    currentEditorMode = savedState.mode === "picker" ? "picker" : "direct";
    status.textContent = "Unsaved changes discarded.";
    renderEditor(currentEditorMode, editorKind(currentEditorMode) === "direct" ? draftDirect : draftPicker);
});

document.getElementById("export-settings").addEventListener("click", async () => {
    if (editorKind(currentEditorMode) === "direct") draftDirect = readEditor();
    else draftPicker = readEditor();
    const chromeCommands = await chrome.commands.getAll();
    const backup = {
        format: "tab-focus-hotkeys",
        version: 1,
        mode: currentMode,
        cycleAll,
        hotkeys: draftDirect,
        pickerHotkeys: draftPicker,
        commandShortcuts: chromeCommands
            .filter((command) => command.name === "jump" || commandNames.includes(command.name))
            .map(({ name, shortcut }) => ({ command: name, shortcut: shortcut || "" }))
    };
    const blob = new Blob([`${JSON.stringify(backup, null, 2)}\n`], { type: "application/json" });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = "tab-focus-hotkeys-settings.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    status.textContent = "Settings exported.";
});

document.getElementById("import-settings").addEventListener("click", () => {
    document.getElementById("import-file").click();
});

document.getElementById("import-file").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
        const backup = JSON.parse(await file.text());
        if (backup?.format !== "tab-focus-hotkeys" || backup.version !== 1 || !["direct", "picker", "hybrid"].includes(backup.mode)) {
            throw new Error("This file is not a supported Tab Focus Hotkeys backup.");
        }
        const validateSites = (sites, mode) => {
            if (!Array.isArray(sites) || sites.length > 10) throw new Error("Each mode must contain at most 10 websites.");
            const normalized = sites.map((site) => {
                const url = typeof site?.url === "string" ? site.url.trim() : "";
                let parsedUrl;
                try { parsedUrl = new URL(url); } catch { throw new Error("A website URL in the backup is invalid."); }
                if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error("Website URLs must use HTTP or HTTPS.");
                if (mode === "direct") {
                    if (!commandNames.includes(site.command)) throw new Error("A direct website has an invalid command slot.");
                    return { command: site.command, url, incognito: site.incognito === true };
                }
                const shortcut = typeof site.shortcut === "string" ? site.shortcut.trim() : "";
                if (!/^[a-z0-9]$/i.test(shortcut)) throw new Error("Launcher keys must be one letter or number.");
                return { shortcut: shortcut.toLocaleUpperCase(), url, incognito: site.incognito === true };
            });
            const identifiers = normalized.map((site) => mode === "direct" ? site.command : site.shortcut.toLocaleUpperCase());
            if (new Set(identifiers).size !== identifiers.length) throw new Error(mode === "direct" ? "Direct command slots must be unique." : "Launcher keys must be unique.");
            return normalized;
        };
        draftDirect = validateSites(backup.hotkeys, "direct");
        draftPicker = validateSites(backup.pickerHotkeys, "picker");
        cycleAll = backup.cycleAll !== false;
        cycleAllToggle.checked = cycleAll;
        currentMode = backup.mode;
        currentEditorMode = backup.mode === "picker" ? "picker" : "direct";
        renderEditor(currentEditorMode, editorKind(currentEditorMode) === "direct" ? draftDirect : draftPicker);
        const importedShortcuts = Array.isArray(backup.commandShortcuts)
            ? backup.commandShortcuts.filter((item) => item?.command && item.shortcut)
            : [];
        const shortcutNote = importedShortcuts.length
            ? ` Shortcut mappings are included (${importedShortcuts.map((item) => `${item.command}: ${item.shortcut}`).join(", ")}), but Chrome requires assigning them manually in its shortcuts page.`
            : " Chrome shortcut assignments are not included in this backup.";
        status.textContent = `Backup loaded. Review the settings, then save to apply them.${shortcutNote}`;
    } catch (error) {
        status.textContent = error.message || "Could not import this settings file.";
    }
});

async function loadSettings() {
    const [{ mode, hotkeys = [], pickerHotkeys, cycleAll: storedCycleAll }, commands] = await Promise.all([
        chrome.storage.sync.get(["mode", "hotkeys", "pickerHotkeys", "cycleAll"]),
        chrome.commands.getAll()
    ]);
    cycleAll = storedCycleAll !== false;
    cycleAllToggle.checked = cycleAll;
    shortcutsByCommand = new Map(commands.map((command) => [command.name, command.shortcut]));
    document.getElementById("launcher-shortcut-value").textContent = shortcutsByCommand.get("jump") || "Not assigned";
    document.getElementById("hybrid-launcher-shortcut-value").textContent = shortcutsByCommand.get("jump") || "Not assigned";
    draftDirect = hotkeys.filter((item) => item.command && item.url).map(({ command, url, incognito }) => ({ command, url, incognito: incognito === true }));
    draftPicker = Array.isArray(pickerHotkeys)
        ? pickerHotkeys.filter((item) => item.url && item.shortcut).map(({ shortcut, url, incognito }) => ({ shortcut, url, incognito: incognito === true }))
        : hotkeys.filter((item) => item.shortcut && item.url).map(({ shortcut, url, incognito }) => ({ shortcut, url, incognito: incognito === true }));
    currentMode = mode || (draftPicker.length && !draftDirect.length ? "picker" : "direct");
    currentEditorMode = currentMode === "picker" ? "picker" : "direct";
    savedState = { mode: currentMode, direct: structuredClone(draftDirect), picker: structuredClone(draftPicker), cycleAll };
    renderEditor(currentEditorMode, editorKind(currentEditorMode) === "direct" ? draftDirect : draftPicker);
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
