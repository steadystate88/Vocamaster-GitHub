import { levels, requireValue } from "./learning.js";
export const format = "vocabulary-studio-pwa";
export function encode(data) {
  return JSON.stringify(
    { format, version: 1, exportedAt: new Date().toISOString(), data },
    null,
    2,
  );
}
const id = (x) => Number.isSafeInteger(x) && x > 0;
const count = (x) => Number.isSafeInteger(x) && x >= 0;
const text = (x) => typeof x === "string";
const date = (x) => text(x) && Number.isFinite(Date.parse(x));
const check = (ok) =>
  requireValue(ok, "Invalid or incomplete backup. No data was replaced.");
export function decode(raw) {
  let backup;
  try {
    backup = JSON.parse(raw);
  } catch {
    throw Error("Choose a valid JSON backup.");
  }
  requireValue(
    backup?.format === format && backup.version === 1,
    "This is not a supported Vocamaster PWA backup.",
  );
  const db = backup.data;
  check(
    db &&
      id(db.next) &&
      db.next < Number.MAX_SAFE_INTEGER &&
      Array.isArray(db.sets) &&
      Array.isArray(db.events),
  );
  const used = new Set();
  function unique(n) {
    check(id(n) && n < db.next && !used.has(n));
    used.add(n);
  }
  for (const d of db.sets) {
    check(
      d &&
        text(d.title) &&
        d.title.trim() &&
        text(d.filename) &&
        text(d.originalTitle) &&
        text(d.checksum) &&
        date(d.imported) &&
        date(d.modified) &&
        Array.isArray(d.entries),
    );
    unique(d.id);
    for (const e of d.entries) {
      check(
        e &&
          e.setId === d.id &&
          text(e.expression) &&
          e.expression.trim() &&
          text(e.meaning) &&
          typeof e.favorite === "boolean" &&
          date(e.created) &&
          date(e.modified),
      );
      unique(e.id);
      const p = e.progress;
      check(
        p &&
          [...levels, "New"].includes(p.status) &&
          count(p.reviews),
      );
      delete p.correct;delete p.incorrect;
      check(
        p.reviews
          ? date(p.lastReviewed) && date(p.nextReview)
          : p.lastReviewed === null && p.nextReview === null,
      );
    }
  }
  for (const e of db.events)
    check(
      e &&
        id(e.entryId) &&
        e.entryId < db.next &&
        date(e.reviewed) &&
        levels.includes(e.status),
    );
  delete db.history;
  return db;
}
