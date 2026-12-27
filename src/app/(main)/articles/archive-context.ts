"use client";

import { createContext, useContext, useLayoutEffect, type RefObject } from "react";

export type ArchivePosition = { top: number; href?: string; articleId?: number };
export const ArchiveContext = createContext<{
  href: string;
  setHref: (path: string) => void;
  position: RefObject<ArchivePosition>;
} | null>(null);

export function useArchivePosition(href: string) {
  const { setHref, position } = useContext(ArchiveContext)!;

  useLayoutEffect(() => {
    const previous = position.current;
    setHref(href);
    let frame = 0;
    let top = window.scrollY;
    // A visit via site search has no clicked card, but still has a list position.
    const track = () => { top = window.scrollY; };
    window.addEventListener("scroll", track, { passive: true });

    if (previous.href === href && (previous.top || previous.articleId !== undefined)) {
      // Wait for Next's scroll reset before restoring, including after browser Back.
      frame = requestAnimationFrame(() => {
        position.current = { top: 0 };
        top = previous.top;
        window.scrollTo({ top, behavior: "instant" });
        if (previous.articleId !== undefined) {
          document.getElementById("article-" + previous.articleId)?.focus({ preventScroll: true });
        }
      });
    } else {
      position.current = { top: 0 };
    }
    return () => {
      window.removeEventListener("scroll", track);
      cancelAnimationFrame(frame);
      if (position.current.articleId === undefined) position.current = { href, top };
    };
  }, [href, position, setHref]);

  return (articleId: number) => {
    position.current = { href, top: window.scrollY, articleId };
  };
}
