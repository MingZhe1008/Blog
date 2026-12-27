import type { NoteSummary } from "./notes";

export type NoteOrder = "directory" | "updated" | "title";
export type NoteFilters = {
  query: string;
  folder: string[];
  high: boolean;
  order: NoteOrder;
};

export type NoteFolder = { count: number; folders: Map<string, NoteFolder> };

const byTitle = new Intl.Collator("zh-CN");
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });

export function updatedDay(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : day.format(date).replaceAll("-", ".");
}

// Count the other folders before selecting a path, so readers can change
// branches without resetting their keyword or frequency filter.
export function noteIndex(notes: NoteSummary[], filters: NoteFilters) {
  const words = filters.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const root: NoteFolder = { count: 0, folders: new Map() };
  const rows: NoteSummary[] = [];
  for (const note of notes) {
    const fields = [note.title, ...note.path, ...note.tags].join(" ").toLowerCase();
    const matches = (!filters.high || note.tags.includes("高频")) &&
      words.every(word => fields.includes(word));
    let node = root;
    if (matches) node.count++;
    for (const name of note.path) {
      let child = node.folders.get(name);
      if (!child) {
        child = { count: 0, folders: new Map() };
        node.folders.set(name, child);
      }
      if (matches) child.count++;
      node = child;
    }
    if (matches && filters.folder.every((part, depth) => note.path[depth] === part)) {
      rows.push(note);
    }
  }

  // getNotes supplies the update order, with id as a stable tiebreaker.
  if (filters.order === "title") {
    rows.sort((a, b) => byTitle.compare(a.title, b.title) || a.id - b.id);
  }
  const groups = new Map<string, NoteSummary[]>();
  for (const note of rows) {
    const key = filters.order === "directory" ? note.path[0] ?? "" : "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(note);
  }
  return { root, groups, rows: [...groups.values()].flat() };
}

export function sortedFolders<T>(node: { folders: ReadonlyMap<string, T> }) {
  return [...node.folders].sort(([a], [b]) => byTitle.compare(a, b));
}
