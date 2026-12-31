import { $, notify, html } from "./ui.js";
import { download } from "./word.js";
import { exportBackup, restoreBackup } from "./store.js";
import { decode } from "./backup.js";

let installPrompt,
  registration,
  offline = "Preparing offline files…",
  durability = "Checking browser storage…";
function display() {
  const box = $("#device");
  if (!box) return;
  $("#offline", box).textContent = offline;
  $("#storage", box).textContent = durability;
  $("#persist", box).hidden =
    !navigator.storage?.persist || durability.startsWith("Persistent");
  $("#install", box).hidden = !installPrompt;
  $("#update", box).disabled = !registration;
  $("#installHelp", box).textContent = matchMedia("(display-mode: standalone)")
    .matches
    ? "Running as an installed app."
    : installPrompt
      ? "Install for quick access from your home screen or desktop."
      : "Use Install app in Chrome or Edge, or Add to Home screen in Chrome on Android. If already installed, launch from your apps.";
}
async function persist() {
  const storage = navigator.storage;
  try {
    const saved =
      (await storage?.persisted?.()) || (await storage?.persist?.());
    durability = saved
      ? "Persistent storage granted. Clearing site data removes this device?s offline copy and unsynced edits."
      : "Storage is best effort. This browser may evict data when space is low. Keep a JSON backup.";
  } catch {
    durability = "Persistent storage is unavailable. Keep a JSON backup.";
  }
  display();
}
export function setupPwa() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    display();
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    display();
    persist();
  });
  persist();
  if (!("serviceWorker" in navigator)) {
    offline =
      "Offline installation requires HTTPS or localhost and service worker support.";
    return;
  }
  navigator.serviceWorker
    .register("./sw.js", { scope: "./", updateViaCache: "none" })
    .then(async (reg) => {
      registration = reg;
      const status = () => {
        offline = reg.waiting
          ? "Update ready. Close every Vocamaster tab and app window, then reopen."
          : reg.active
            ? "Ready offline. Your library is stored on this device."
            : "Preparing offline files…";
        display();
      };
      const watch = () => {
        reg.installing?.addEventListener("statechange", () => {
          status();
          if (reg.waiting && reg.active)
            notify(
              "Update ready. Close all Vocamaster windows and reopen to update.",
            );
        });
      };
      reg.addEventListener("updatefound", watch);
      watch();
      status();
      await navigator.serviceWorker.ready;
      status();
    })
    .catch(() => {
      offline = "Offline installation failed. Reconnect and reload over HTTPS.";
      display();
    });
}
export function settingsPanel(view, ctx) {
  view.insertAdjacentHTML(
    "afterbegin",
    `<section id="device"><h2>Installation & offline access</h2>
 <p id="offline" role="status"></p><p id="installHelp"></p>
 <div class="row"><button class="btn primary" id="install" hidden>Install app</button><button class="btn outline" id="update">Check for updates</button></div>
 <h3>Device storage</h3><p id="storage"></p><button class="btn outline" id="persist">Request persistent storage</button></section>
 <section><h2>Backup & transfer</h2><p>Save your vocabulary, favorites and reviews as a private JSON file. Transfer it to another device to replace its library. Exported files are not encrypted. Restored data syncs to your other devices.</p>
 <div class="row"><button class="btn primary" id="backup">Export JSON backup</button>
 <button class="btn outline" id="restore">Import JSON backup</button>
 <input type="file" id="json" accept=".json,application/json" hidden></div>
 <div id="preview" role="status"></div></section>`,
  );
  display();
  $("#persist", view).onclick = persist;
  $("#install", view).onclick = async () => {
    const prompt = installPrompt;
    if (!prompt) return;
    installPrompt = null;
    display();
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {
      notify("Use the browser menu to install.");
    }
  };
  $("#update", view).onclick = async () => {
    try {
      await registration.update();
      notify(
        registration.waiting
          ? "Close every Vocamaster window and reopen to update."
          : registration.installing
            ? "Downloading the update…"
            : "No new update found.",
      );
    } catch {
      notify("Connect to the internet to check for updates.");
    }
  };
  $("#backup", view).onclick = async () => {
    try {
      download(
        await exportBackup(),
        "Vocamaster-" +
          new Date().toISOString().replace(/[:.]/g, "-") +
          ".json",
        "application/json",
      );
    } catch (e) {
      notify(e.message);
    }
  };
  const input = $("#json", view),
    preview = $("#preview", view);
  $("#restore", view).onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    preview.textContent = "Checking backup…";
    try {
      const raw = await file.text(),
        data = decode(raw);
      preview.innerHTML = `<article><b>${html(file.name)}</b><p>${data.sets.length} sets · ${data.sets.reduce((n, d) => n + d.entries.length, 0)} expressions · ${data.events.length} reviews</p><p>This replaces the library on this device and, after sync, your other devices. Export your current data first.</p><button id="replace" class="btn danger">Replace library</button><button class="btn" id="cancel">Cancel</button></article>`;
      $("#cancel", view).onclick = () => preview.replaceChildren();
      $("#replace", view).onclick = async (event) => {
        if (
          !confirm(
            "Replace all synced vocabulary, progress and history with this backup?",
          )
        )
          return;
        event.target.disabled = true;
        try {
          await restoreBackup(raw);
          await ctx.go(0);
          notify("Backup restored on this device.");
        } catch (e) {
          preview.textContent = "Restore failed: " + e.message;
        }
      };
    } catch (e) {
      preview.textContent = e.message;
    }
  };
}
