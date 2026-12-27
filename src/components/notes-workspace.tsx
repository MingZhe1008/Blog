"use client";

import { useLayoutEffect, useState, type ReactElement } from "react";
import { usePathname, useSelectedLayoutSegment } from "next/navigation";
import type { NoteSummary } from "@/lib/notes";
import { DesktopNotes } from "./desktop-notes";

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
  const [articles, setArticles] = useState(() => new Map<string, ReactElement>());
  // A refreshed directory may have renamed or unpublished cached entries.
  useLayoutEffect(() => {
    setArticles(previous => previous.size ? new Map() : previous);
  }, [notes]);
  return (
    <DesktopNotes
      notes={notes}
      remember={(href, article) =>
        setArticles(previous => new Map(previous).set(href, article))
      }
    >
      {articles.get(path) ?? (path === "/notes/" + segment ? children : null)}
    </DesktopNotes>
  );
}
