"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import { useLocale } from "next-intl";

export function NoteScrollTop({ reading }: { reading: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const en = useLocale() === "en";

  useLayoutEffect(() => {
    const main = button.current?.closest("main");
    if (!main) return;
    let frame = 0;
    function measure() {
      frame = 0;
      const content = main?.querySelector(reading ? ".note-reading" : "#note-results");
      if (!content || window.scrollY < 1) {
        setProgress(null);
        return;
      }
      // Finish at the bottom of the text, excluding navigation and site footer.
      const dock = reading && main ? parseFloat(getComputedStyle(main).getPropertyValue("--nr-bottom")) || 0 : 0;
      const distance = content.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + dock;
      setProgress(distance - window.scrollY < 1 ? 100 : Math.min(99, Math.round(100 * window.scrollY / distance)));
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const resize = new ResizeObserver(schedule);
    resize.observe(main);
    const body = main.querySelector(".nr-body");
    if (body) resize.observe(body);
    const toolbar = main.querySelector(".nr-toolbar");
    if (toolbar) resize.observe(toolbar);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // Let the reader finish inserting its outline before measuring the page.
    schedule();
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [reading]);

  const label = en ? "Back to top" : "返回顶部";
  const description = en
    ? (reading ? "Reading progress" : "List progress")
    : (reading ? "阅读进度" : "浏览进度");
  return (
    <button
      ref={button}
      hidden={progress === null}
      type="button"
      className="nr-scroll-top"
      title={label + " · " + (progress ?? 0) + "%"}
      aria-label={label}
      aria-description={description + " " + (progress ?? 0) + "%"}
      onClick={() => {
        if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
        const title = button.current?.closest("main")?.querySelector("h1");
        if (title) {
          title.tabIndex = -1;
          title.focus({ preventScroll: true });
        }
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" });
      }}
    >
      <svg className="nr-progress-ring" viewBox="0 0 48 48" fill="none" stroke="currentColor"
        strokeWidth="2.5" aria-hidden="true">
        <circle cx="24" cy="24" r="22" opacity=".18" />
        <circle cx="24" cy="24" r="22" pathLength="100" strokeLinecap="round"
          strokeDasharray="100" strokeDashoffset={100 - (progress ?? 0)} />
      </svg>
      <ArrowUp size={20} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
