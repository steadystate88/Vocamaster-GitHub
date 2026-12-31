export const $ = (selector, parent = document) =>
  parent.querySelector(selector);
export const html = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function icon(name, size = 24, fill = "none") {
  return `<svg aria-hidden="true" width="${size}" height="${size}" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><use href="icons.svg#${name}"></use></svg>`;
}
export const button = (label, action, id = "", cls = "btn", disabled = false) =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${id}" ${disabled ? "disabled" : ""}>${label}</button>`;
export const bar = (n) =>
  `<div class="meter-track" role="progressbar" aria-label="Progress" aria-valuenow="${n}"><div class="meter-fill" style="width:${n}%"></div></div>`;
let timer;
export function notify(message) {
  const out = $("#notice");
  clearTimeout(timer);
  out.textContent = message;
  out.hidden = false;
  timer = setTimeout(() => (out.hidden = true), 4500);
}
export const clock = (n) =>
  Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
export function shuffle(cards, index) {
  const next = cards.slice();
  for (let j = next.length - 1; j > index; j--) {
    const k = index + Math.floor(Math.random() * (j - index + 1));
    [next[j], next[k]] = [next[k], next[j]];
  }
  return next;
}

export function player(set){
  const speaker='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/></svg>';
  return '<div class="player">'+button(speaker+" Play","speak",set.id,"btn outline",!set.entries.length)+
    button("Pause","pauseReading",set.id,"btn",true)+button("Stop","stopReading",set.id,"btn danger",true)+
    '<small aria-live="polite"></small></div>';
}
