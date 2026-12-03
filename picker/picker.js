// Tab Launcher input: maps a pressed letter to a saved site and asks the service worker to open it.
window.addEventListener("keyup", handlePickerKey);

async function handlePickerKey(event) {
    if (["Alt", "Control", "Meta", "Shift"].includes(event.key)) return;
    if (event.key === "Escape") {
        window.close();
        return;
    }

    const pressedKey = event.key.toLocaleUpperCase();
    document.getElementById("prompt").textContent = pressedKey;
    const { pickerHotkeys = [] } = await chrome.storage.sync.get("pickerHotkeys");
    const entry = pickerHotkeys.find((item) => (item.shortcut || "").toLocaleUpperCase() === pressedKey);
    if (!entry) {
        document.getElementById("result").textContent = "Not Found";
        return;
    }

    try {
        const response = await chrome.runtime.sendMessage({ url: entry.url, incognito: entry.incognito === true });
        if (response?.status === "error") {
            document.getElementById("result").textContent = response.message || "The request could not be completed.";
            return;
        }
        window.close();
    } catch (error) {
        document.getElementById("result").textContent = error.message || "The request could not be completed.";
    }
}
