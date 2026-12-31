import { fileTitle } from "./sets.js";
import { shuffle } from "./ui.js";
export const now = () => new Date().toISOString();
export function requireValue(ok, message) {
  if (!ok) throw Error(message);
}
export const levels = ["Don't Know", "Still Learning", "Mastered"];

export function append(db, deck, { expression, meaning }) {
  requireValue(
    expression?.trim() && typeof meaning === "string",
    "Enter an expression and meaning.",
  );
  const created = now();
  deck.modified = created;
  deck.entries.push({
    id: db.next++,
    setId: deck.id,
    expression,
    meaning,
    created,
    modified: created,
    favorite: false,
    progress: {
      status: "New",
      reviews: 0,
      lastReviewed: null,
      nextReview: null,
    },
  });
}

export function applyImport(db, p, mode, replace) {
  const title = fileTitle(p.filename);
  requireValue(title.trim(), "Choose a document with a nonempty filename.");
  const matches = db.sets.filter(
    (d) =>
      d.checksum === p.checksum ||
      d.filename.toLowerCase() === p.filename.toLowerCase(),
  );
  if (mode === "preview")
    return {
      preview: { ...p, title },
      matches: matches.map(({ id, title, filename }) => ({
        id,
        title,
        filename,
      })),
    };
  requireValue(
    mode === "copy" ||
      mode === "replace" ||
      (mode === "save" && !matches.length),
    "Already imported. Preview again to choose replace or copy.",
  );
  let deck;
  if (mode === "replace") {
    deck = matches.find((d) => d.id === replace);
    requireValue(deck, "Choose a matching set.");
  } else {
    deck = { id: db.next++ };
    db.sets.push(deck);
  }
  Object.assign(deck, {
    title,
    originalTitle: title,
    filename: p.filename,
    checksum: p.checksum,
    imported: now(),
    entries: [],
  });
  for (const item of p.entries) append(db, deck, item);
  return { id: deck.id };
}
export function review(entry, status) {
  requireValue(levels.includes(status), "Unknown rating.");
  const p = entry.progress;
  p.status = status;
  p.reviews++;
  p.lastReviewed = now();
  p.nextReview = new Date(
    Date.now() +
      [600000, 86400000, 604800000][levels.indexOf(status)],
  ).toISOString();
  return { entryId: entry.id, status, reviewed: p.lastReviewed };
}
export function select(db, s) {
  const pool = s.sets.flatMap(
    (id) => db.sets.find((d) => d.id === id)?.entries || [],
  );
  const ids = s.ids && new Set(s.ids);
  let list = pool.filter((e) => {
    if (ids && !ids.has(e.id)) return false;
    const p = e.progress;
    switch (s.filter) {
      case "Favorites":
        return e.favorite;
      case "Unmastered":
        return p.status !== "Mastered";
      case "Weak":
        return (
          p.status !== "New" && (p.status !== "Mastered")
        );
      default:
        return true;
    }
  });
  requireValue(list.length, "No matching expressions. Try another filter.");
  if (s.random) list = shuffle(list, 0);
  else if (s.filter === "Weak") {
    const due = (e) =>
      Date.parse(e.progress.nextReview);
    list.sort((a, b) => due(a) - due(b));
  }
  return { list, pool };
}
