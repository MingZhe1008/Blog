"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArchiveContext, type ArchivePosition } from "./archive-context";
import "./archive.css";

export default function ArticlesLayout({ children }: { children: ReactNode }) {
  // Scoped to this route tree. A direct link (or another tab) has no previous list.
  const [href, setHref] = useState("/articles");
  const position = useRef<ArchivePosition>({ top: 0 });
  return <ArchiveContext.Provider value={{ href, setHref, position }}>{children}</ArchiveContext.Provider>;
}
