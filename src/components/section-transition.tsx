"use client";

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

type Navigate = (href: string, event: { preventDefault(): void }) => void;
const NavigateContext = createContext<Navigate>(() => {});
const IntroContext = createContext(true);
export const useSectionNavigate = () => useContext(NavigateContext);
export const useInitialIntro = () => useContext(IntroContext);

export function sectionOf(path: string) {
  return path.split("/", 2)[1];
}

type Pending = { href: string; finish: (committed: boolean) => void };

export function SectionTransition({ header, children }: { header: ReactNode; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const section = sectionOf(path);
  const previous = useRef(section);
  const [initialHome, setInitialHome] = useState(path === "/");
  const content = useRef<HTMLDivElement>(null);
  const pending = useRef<Pending | null>(null);

  const navigate: Navigate = (href, event) => {
    pending.current?.finish(false);
    const page = content.current;
    if (!page || sectionOf(href) === section || !document.startViewTransition) return;

    // A skipped transition can still invoke its callback. Don't dispatch
    // a superseded click, or push twice if the snapshot itself was slow.
    let dispatched = false;
    function push() {
      if (dispatched || pending.current?.finish !== finish) return;
      dispatched = true;
      router.push(href);
    }
    let release!: () => void;
    const committed = new Promise<void>(resolve => { release = resolve; });
    // Separate snapshots keep the old page at its own scroll position and
    // width, even if the new page has no scrollbar or a different header.
    const scroll = window.scrollY;
    const pageStyle = page.style;
    const transition = document.startViewTransition(() => {
      push();
      return committed;
    });
    pageStyle.viewTransitionName = "blog-previous";
    event.preventDefault();
    // Release the frozen snapshot on slow routes. The new page still lifts
    // when the router commits, without leaving a blank page in the meantime.
    function fallback() {
      push();
      finish(false);
    }
    const timeout = window.setTimeout(fallback, 250);
    function finish(ok: boolean) {
      if (pending.current?.finish !== finish) return;
      pending.current = null;
      window.clearTimeout(timeout);
      pageStyle.removeProperty("view-transition-name");
      if (ok && scroll > 0) {
        // Keep the outgoing content below the sticky header.
        const style = document.documentElement.style;
        style.setProperty("--blog-scroll", `${scroll}px`);
        void transition.finished.then(() => style.removeProperty("--blog-scroll"));
      }
      if (!ok) transition.skipTransition();
      release();
    }
    pending.current = { href, finish };
    void transition.ready.catch(fallback);
  };

  useLayoutEffect(() => () => pending.current?.finish(false), []);
  useLayoutEffect(() => {
    if (previous.current === section) return;
    previous.current = section;
    setInitialHome(false);
    const request = pending.current;
    const captured = request?.href === path;
    request?.finish(captured);
    if (captured || !content.current?.animate) return;

    // Also covers history navigation and browsers without view transitions.
    const lift = content.current.animate([
      { opacity: 0, transform: "translateY(15px)" },
      { opacity: 1, transform: "translateY(0)" },
    ], { duration: 280, easing: "cubic-bezier(.22,.68,.23,1)" });
    return () => lift.cancel();
  }, [section, path]);

  return (
    <NavigateContext.Provider value={navigate}>
      {header}
      <IntroContext.Provider value={initialHome || section === "animation-demo"}>
        <div className="public-site__content" ref={content}>{children}</div>
      </IntroContext.Provider>
    </NavigateContext.Provider>
  );
}
