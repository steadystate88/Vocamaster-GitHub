import { shuffle } from "./ui.js";

export function orderEntries(entries, order, ranks) {
  if (order === "random") {
    if (!ranks.size)
      shuffle(entries, 0).forEach((entry, i) => ranks.set(entry.id, i));
    for (const entry of entries)
      if (!ranks.has(entry.id)) ranks.set(entry.id, ranks.size);
    return [...entries].sort((a, b) => ranks.get(a.id) - ranks.get(b.id));
  }
  const direction = order === "oldest" ? 1 : -1;
  return [...entries].sort(
    (a, b) =>
      direction *
      (Date.parse(a.created) - Date.parse(b.created) || a.id - b.id),
  );
}

export function mergeSets(db, { ids, title }) {
  const name = title.trim();
  if (!name || name.length > 255)
    throw Error("Enter a set name up to 255 characters.");
  const selected = new Set(ids);
  if (selected.size < 2) throw Error("Select at least two sets.");
  const sources = [...selected].map((id) => db.sets.find((d) => d.id === id));
  if (sources.some((d) => !d))
    throw Error("A selected set no longer exists. Refresh the library.");
  const id = db.next++,
    timestamp = new Date().toISOString();
  const merged = {
    id,
    title: name,
    originalTitle: name,
    filename: "",
    checksum: "",
    imported: timestamp,
    modified: timestamp,
    entries: sources.flatMap((d) =>
      d.entries.map((e) => ({ ...e, setId: id })),
    ),
  };
  db.sets = [...db.sets.filter((d) => !selected.has(d.id)), merged];
  return { id };
}

export function fileTitle(filename) {
  return filename.replace(/\.docx?$/i, "");
}

export function migrateTitles(sets) {
  for (const deck of sets) {
    const title = fileTitle(deck.filename);
    if (!title.trim()) continue;
    if (deck.title === deck.originalTitle) deck.title = title;
    deck.originalTitle = title;
  }
  return sets;
}

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});
const orders = {
  oldest: "Oldest first",
  newest: "Newest first",
  az: "Set name · A–Z",
  za: "Set name · Z–A",
};
let order = "newest";

export function sortedSets(sets, mode = order) {
  const direction = mode === "newest" || mode === "za" ? -1 : 1;
  return [...sets].sort((a, b) => {
    const difference =
      mode === "az" || mode === "za"
        ? collator.compare(a.title, b.title)
        : Date.parse(a.imported) - Date.parse(b.imported);
    return direction * (difference || a.id - b.id);
  });
}

export function sortControl() {
  return `<label class="set-order">Sort sets by<select aria-label="Sort sets by">${Object.entries(
    orders,
  )
    .map(
      ([value, label]) =>
        `<option value="${value}" ${value === order ? "selected" : ""}>${label}</option>`,
    )
    .join("")}</select></label>`;
}

export function bindSort(view, onChange) {
  const select = view.querySelector(".set-order select");
  if (select)
    select.onchange = () => {
      order = select.value;
      onChange();
    };
}

export function uploadTime(value) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
}
