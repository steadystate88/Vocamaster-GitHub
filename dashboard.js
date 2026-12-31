import { uploadTime } from "./sets.js";
import { pct, date, stats, setLabel } from "./data.js";
import { html, icon, bar, button, player } from "./ui.js";

export function deckRow(d, data, library = true) {
  const { percent, last, mastered } = stats(d.entries);
  const duplicate = data.sets.some(
    (s) => s.id !== d.id && s.filename === d.filename,
  );
  const source =
    (d.originalTitle !== d.title
      ? "Original title: " + html(d.originalTitle) + " · "
      : "") +
    html(d.filename || (d.manual ? "Created manually" : "Merged set")) +
    (duplicate ? " #" + d.id : "");
  return `<div class="deck">
 ${button("<b>" + html(library ? d.title : setLabel(d, data.sets)) + "</b>" + (library ? "<small>" + source + "</small>" : "") + "<small>" + d.entries.length + " expressions · " + mastered + " mastered</small>", "deck", d.id, "")}
 <div class="meter"><small>${percent}% mastered</small>${bar(percent)}</div>
 ${library ? `<small>Uploaded ${uploadTime(d.imported)} · Last reviewed ${date(last)}</small>` : ""}
 ${library ? player(d):""}
 ${button("Review →", "review", d.id)}</div>`;
}
function activity(events) {
  const days = Array.from({ length: 7 }, (_, j) => {
    const d = new Date();
    d.setDate(d.getDate() + j - 6);
    return {
      name: d.toLocaleDateString("en", { weekday: "short" }),
      count: events.filter(
        (e) => new Date(e.reviewed).toDateString() === d.toDateString(),
      ).length,
    };
  });
  const max = Math.max(1, ...days.map((d) => d.count));
  return `<section><h2>Learning activity</h2><small>Reviews over the last 7 days</small><div class="chart">${days.map((d) => `<div><small>${d.count}</small><i style="height:${5 + (85 * d.count) / max}px"></i><small>${d.name}</small></div>`).join("")}</div></section>`;
}
export function historyPage({ events, words }) {
  const lookup = new Map(words.map((e) => [e.id, e.expression]));
  return (
    activity(events) +

    "<section><h2>Reviews</h2>" +
    events
      .slice()
      .reverse()
      .map(
        (v) =>
          `<div class="line">${date(v.reviewed)} · ${html(lookup.get(v.entryId) ?? "Deleted expression")}<b>${html(v.status)}</b></div>`,
      )
      .join("") +
    "</section>"
  );
}
export function dashboard(data) {
  const {
    sets,
    total,
    mastered,
    events,
    words,
    difficult,
  } = data;
  const fresh = words.filter((e) => !e.progress.reviews).length;
  const progress = pct(mastered, total);
  const metrics = [
    [
      "library-big",
      "Vocabulary sets",
      sets.length,
      sets.length ? "In your library" : "Ready for import",
    ],
    ["book-open", "Expressions", total, fresh + " not reviewed"],
    ["circle-check", "Mastered", mastered, progress + "% overall mastery"],
    ["history","Reviews",events.length,"All time"],
  ];
  const actions = [
    ["layers", "Review Flashcards", "review"],
    ["target", "Practice Weak Expressions", "weak"],
  ];
  return `<div class="hero"><div><small>YOUR STUDY SPACE</small><h1>${total ? "Keep building your vocabulary." : "Start your vocabulary collection."}</h1>
 <p>${total ? mastered + " of " + total + " expressions mastered. Pick up where you left off." : "Turn your Word documents into flashcards."}</p>
 ${button((total ? "Continue Learning" : "Open library") + icon("arrow-right", 18), total ? "resume" : "go", 1, "btn primary")}</div>
 <div class="art" aria-hidden="true"><div></div><div></div><div>${icon("star", 22, "#ffcb63")}<b>Aa</b><i></i><i></i></div></div></div>
 <div class="metrics">${metrics.map(([ic, name, value, sub]) => `<section>${icon(ic)}<small>${name}</small><h1>${value}</h1><small>${sub}</small></section>`).join("")}</div>
 <div class="quick">${actions.map(([ic, name, a]) => button(icon(ic) + name + icon("arrow-right", 17), a, "", "")).join("")}</div>
 <div class="columns">${activity(events)}<section><h2>Learning progress</h2><div class="progress"><div class="ring" style="background:conic-gradient(var(--accent) ${progress}%,var(--line) 0)"><b>${progress}%</b></div><div><p>● Mastered　${mastered}</p><p>● Still learning　${total - mastered - fresh}</p><p>● Not reviewed　${fresh}</p></div></div></section></div>
 <section><div class="line"><h2>Progress by set</h2>${button("View library →", "go", 1)}</div>${sets.map((d) => deckRow(d, data, false)).join("") || "<p>Create a set in your library or import documents in Settings.</p>"}</section>
`;
}
