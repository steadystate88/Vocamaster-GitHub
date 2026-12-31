import {startCloud,cloudPanel,paint} from "./cloud.js";
import {setTheme} from "./store.js";
import { api, pct } from "./data.js";
import { $, html, bar, button, icon, notify } from "./ui.js";
import { dashboard, historyPage } from "./dashboard.js";
import { imports } from "./import.js";
import { library } from "./library.js";
import { study } from "./study.js";
import { setupPwa, settingsPanel } from "./device.js";

const pages = [
  "Dashboard",
  "Vocabulary Library",
  "Import Documents",
  "Flashcards",
  null,
  "Difficult Expressions",
  "Learning History",
  "Settings",
];
const icons = [
  "layout-dashboard",
  "library-big",
  "cloud-upload",
  "layers",
  null,
  "target",
  "history",
  "settings",
];
let page = 0,
  options = {},
  controller = {},
  version = 0,
  request = 0;
const ctx = { go, refresh, data: { sets: [], total: 0, mastered: 0 } };
document.body.classList.toggle(
  "dark",
  matchMedia("(prefers-color-scheme: dark)").matches,
);
const schemes=["Green","Ocean","Violet","Rose"];
try {
  const saved=localStorage.getItem("vocamaster-scheme");
  if(schemes.includes(saved)) document.body.dataset.scheme=saved;
} catch {}
function shell() {
  const { sets, mastered, total } = ctx.data;
  const active = page === 1 && sets.find((s) => s.id === options.deckId);
  $("aside").innerHTML =
    `<div class="brand"><span>${icon("book-open")}</span><div>Vocamaster<small>Files 1.0</small></div></div><small>WORKSPACE</small>
 ${pages.map((name, i) => !name || i===2 ? "" : button(icon(icons[i], 19) + name, "go", i, "nav" + (page === i ? " current" : ""))).join("")}
 <button class="nav" data-action="go" data-id="7" id="syncBadge"></button><div class="foot"><b>Mastery</b><small>${mastered} of ${total} expressions</small>${bar(pct(mastered, total))}</div>`;
  $("header").innerHTML =
    `<button class="hamb" data-action="menu" aria-label="Open menu">${icon("menu")}</button><h1>${html(active ? active.title : pages[page])}</h1><button data-action="theme" aria-label="Toggle theme">${icon(document.body.classList.contains("dark") ? "sun" : "moon")}</button>`;
  $("header").insertAdjacentHTML("beforeend",'<button id="syncStatus" class="btn" data-action="go" data-id="7" hidden></button>');
  paint();
}
async function refresh() {
  const token = ++request;
  const data = await api("dashboard");
  if (token !== request) return;
  data.words = data.sets.flatMap((d) => d.entries);
  data.difficult = data.words
    .filter(
      (e) =>

        !["Mastered", "New"].includes(e.progress.status),
    )
    .sort((a, b) => Date.parse(a.progress.nextReview) - Date.parse(b.progress.nextReview));
  ctx.data = data;
  if(typeof data.theme==="boolean") document.body.classList.toggle("dark",data.theme);
  shell();
}
function menu(open) {
  $("aside").classList.toggle("open", open);
  $(".veil").hidden = !open;
}
function settings(view) {
  view.innerHTML = `<section><h2>Appearance</h2><label><input type="checkbox" role="switch" id="darkMode" ${document.body.classList.contains("dark") ? "checked" : ""}> Dark mode</label><label class="scheme">Color scheme on this device<select id="scheme">${schemes.map(name=>"<option>"+name+"</option>").join("")}</select></label><h2>Review schedule</h2><p>Practice weak expressions prioritizes overdue cards. Ratings schedule another review in 10 minutes, one day or one week.</p></section>`;
  $("#darkMode").onchange = toggleTheme;
  settingsPanel(view, ctx);
  cloudPanel(view);
  view.insertAdjacentHTML("afterbegin",button("Version history","versions","","btn outline"));
  const scheme=$("#scheme",view);
  scheme.value=document.body.dataset.scheme||"Green";
  scheme.onchange=()=>{
    document.body.dataset.scheme=scheme.value;
    try {localStorage.setItem("vocamaster-scheme",scheme.value)}
    catch {notify("Color scheme applied for this session only.")}
  };
  view.insertAdjacentHTML("afterbegin",'<details class="session-settings import-panel"><summary>Import Documents</summary><div id="documents"></div></details>');
  return imports($("#documents",view),ctx);
}
function toggleTheme() {
  const dark = document.body.classList.toggle("dark");
  setTheme(dark).catch(e=>notify(e.message));
  if ($("#darkMode")) $("#darkMode").checked = dark;
  shell();
}
async function go(next, params = {}) {
  const token = ++version;
  controller.destroy?.();
  controller = {};
  menu(false);
  page = next;
  options = params;
  const view = document.createElement("div");
  view.id = "view";
  view.setAttribute("aria-live", "polite");
  $("#view").replaceWith(view);
  window.scrollTo(0, 0);
  shell();
  view.textContent = "Loading…";
  try {
    await refresh();
    if (version !== token) return;
    switch (page) {
      case 0:
        view.innerHTML = dashboard(ctx.data);
        break;
      case 1:
      case 5:
        controller = library(view, ctx, { ...params, weak: page === 5 });
        break;
      case 2:
        controller = imports(view, ctx);
        break;
      case 3:
        controller = study(view, ctx, params);
        break;
      case 6:
        view.innerHTML = historyPage(ctx.data);
        break;
      case 7:
        controller=settings(view);
        break;
    }
  } catch (e) {
    view.innerHTML =
      '<p role="alert">' +
      html(e.message) +
      "</p>" +
      button("Try again", "go", page);
  }
}
async function dispatch(a, id) {
  switch (a) {
    case "versions": {
      const editor=$("#editor");
      const releases=[
        "GitHub Pages edition: local JSON files, optional Google Drive sync and private snapshots. Earlier versions describe the original app.",
        "Improved set deletion sync and cross-tab refresh. Added Play, Pause, Resume, Stop, clear search, highlighted ratings and animated controls. Moved favorites to the left and grouped flashcard actions below navigation.",
        "Fixed-height flashcards with scrollable text, smaller meanings, animated swipes and left-aligned Start review. Added spoken review, Stop and version history. Retired Quiz and its saved results.",
        "Added swipe navigation, one-row ratings, version label, new sets with duplicate checks and confirmed multi-set deletion. Moved imports into Settings and added Ocean, Violet and Rose.",
        "Added folded and wide layouts, stacked entries, compact set options, newest-first lists, empty study selection and a sticky Start button.",
        "Fixed rapid deletions that could pause sync and leave devices showing different expression counts.",
        "Added private cloud sync, offline edits, conflict choices, migration of device libraries, and manual and automatic cloud backups.",
        "First private release: installable offline app, Word import, set management, sorting, merging, favorites, flashcards, quizzes, review history, dark mode and JSON transfer."
      ];
      editor.innerHTML='<form method="dialog"><div class="line"><h2>Version history</h2><button class="btn primary">Close</button></div>'+
        releases.map((text,i)=>'<h3>Version '+(i===0?"Files 1.0":8-i)+'</h3><p>'+text+'</p>').join("")+'</form>';
      editor.showModal();
      return;
    }
    case "menu":
      menu(true);
      break;
    case "theme":
      toggleTheme();
      break;
    case "go":
      return go(id);
    case "review":
      return go(3, { deckId: id });
    case "weak":
      return go(3, { weak: true });
    case "deck":
      return go(1, { deckId: id });
    case "resume": {
      const latest = ctx.data.words
        .filter((e) => e.progress.lastReviewed)
        .sort((a, b) =>
          b.progress.lastReviewed.localeCompare(a.progress.lastReviewed),
        )[0];
      return go(3, { deckId: latest?.setId, resume: latest?.id });
    }
    default:
      return controller.action?.(a, id);
  }
}
$(".veil").onclick = () => menu(false);
document.addEventListener("click", (event) => {
  const b = event.target.closest("[data-action]");
  if (!b || b.disabled || b.dataset.pending) return;
  b.dataset.pending = "true";
  dispatch(b.dataset.action, Number(b.dataset.id))
    .catch((e) => notify(e.message))
    .finally(() => delete b.dataset.pending);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") menu(false);
  if (!$("#editor").open && $(".veil").hidden) controller.key?.(event);
});
setupPwa();
go(0).then(()=>startCloud(sequence=>{
  if(sequence!==undefined && sequence<=ctx.data.sequence)return;
  if([0,6].includes(page)) go(page,options);
  else if([1,5].includes(page)) refresh().then(()=>controller.reload?.());
  else refresh().then(()=>{if($("#darkMode")) $("#darkMode").checked=document.body.classList.contains("dark")});
}));
