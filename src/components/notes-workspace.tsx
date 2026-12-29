"use client";

import { useLayoutEffect, useMemo, useState } from "react";
import { usePathname, useSelectedLayoutSegment } from "next/navigation";
import type { NoteSummary } from "@/lib/notes";
import { DesktopNotes, noteLifetime } from "./desktop-notes";
import type { NoteView } from "./read-desktop-note";

type ReadNote = { view: NoteView; expires: number };

export function NotesWorkspace({
  notes,
  children,
}: {
  notes: NoteSummary[];
  children: React.ReactNode;
}) {
  const path = usePathname();
  const segment = useSelectedLayoutSegment();
  // Native history can change the URL without changing the server slot.
  // Keep successfully validated views for back/forward navigation.
  const [articles, setArticles] = useState(() => new Map<string, ReadNote>());
  const serverPath = "/notes/" + segment;
  const serverExpires = useMemo(() => Date.now() + noteLifetime, [segment, notes]);
  // Re-check freshness on a history traversal without interrupting an open
  // reader. A null slot lets DesktopNotes recover that URL without pushing it.
  const selected = useMemo(() => {
    const entry = articles.get(path);
    if (entry) return entry.expires > Date.now() ? entry.view.article : null;
    return path === serverPath && serverExpires > Date.now() ? children : null;
  }, [articles, path, serverPath, serverExpires, children]);
  // A refreshed directory may have renamed or unpublished cached entries.
  useLayoutEffect(() => {
    setArticles(previous => previous.size ? new Map() : previous);
  }, [notes]);
  return (
    <DesktopNotes
      notes={notes}
      recentRead={href => articles.get(href) ?? { expires: href === serverPath ? serverExpires : 0 }}
      remember={(href, view, expires) => {
        setArticles(previous => {
          const next = new Map(previous);
          next.delete(href);
          if (next.size >= 8) next.delete(next.keys().next().value!);
          return next.set(href, { view, expires });
        });
      }}
    >
      {selected}
    </DesktopNotes>
  );
}
