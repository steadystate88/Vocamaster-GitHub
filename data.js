export function setLabel(deck, sets) {
  const same = sets.filter((d) => d.title === deck.title);
  if (same.length < 2) return deck.title;
  const copy = same.filter((d) => d.filename === deck.filename).length > 1;
  return (
    deck.title +
    " · " +
    (deck.filename || (deck.manual ? "Created manually" : "Merged set")) +
    (copy ? " #" + deck.id : "")
  );
}
export function matchesSet(deck, search) {
  return [deck.title, deck.originalTitle, deck.filename].some((value) =>
    value?.toLowerCase().includes(search.trim().toLowerCase()),
  );
}

export const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
export const date = (s) =>
  s
    ? new Date(s).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";
export const ratings = ["Don't Know", "Still Learning", "Mastered"];
export function stats(entries) {
  const mastered = entries.filter(
    (e) => e.progress.status === "Mastered",
  ).length;
  return {
    mastered,
    percent: pct(mastered, entries.length),
    last:
      entries
        .map((e) => e.progress.lastReviewed)
        .filter(Boolean)
        .sort()
        .at(-1) || "",
  };
}
export { api } from "./store.js";
