"use client";

import { ChevronRight, Folder, FolderOpen, LayoutGrid } from "lucide-react";
import { useLocale } from "next-intl";
import { sortedFolders, type NoteFolder } from "@/lib/note-index";

type Props = {
  root: NoteFolder;
  selected: string[];
  expanded: Set<string>;
  toggle: (path: string[]) => void;
  select: (path: string[]) => void;
  reset: () => void;
};

export function NotesTree({ root, selected, expanded, toggle, select, reset }: Props) {
  const en = useLocale() === "en";
  const current = JSON.stringify(selected);

  function branch(node: NoteFolder, parents: string[]): React.ReactNode {
    return sortedFolders(node).map(([name, child]) => {
      const path = [...parents, name];
      const key = JSON.stringify(path);
      const open = expanded.has(key);
      const Icon = open && child.folders.size ? FolderOpen : Folder;
      const label = (open ? (en ? "Collapse " : "收起") : (en ? "Expand " : "展开")) + name;
      return (
        <li key={key}>
          <div className="ni-folder">
            <button
              type="button"
              disabled={!child.count && current !== key}
              aria-current={current === key || undefined}
              onClick={() => select(path)}
            >
              {!parents.length && <Icon size={17} aria-hidden="true" />}
              <span title={name}>{name}</span><small>{child.count}</small>
            </button>
            {child.folders.size > 0 && (
              <button type="button" className="ni-branch" aria-expanded={open}
                aria-label={label} title={label} onClick={() => toggle(path)}>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            )}
          </div>
          {open && child.folders.size > 0 && <ul>{branch(child, path)}</ul>}
        </li>
      );
    });
  }

  return (
    <nav id="note-directory" aria-label={en ? "Notes directory" : "笔记目录"}>
      <button type="button" className="ni-all" aria-current={!selected.length || undefined} onClick={reset}>
        <LayoutGrid size={16} aria-hidden="true" />
        {en ? "All notes" : "全部笔记"}<small>{root.count}</small>
      </button>
      <ul>{branch(root, [])}</ul>
    </nav>
  );
}
