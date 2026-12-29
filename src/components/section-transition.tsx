"use client";

import { Component, createContext, createRef, useContext, type ReactNode } from "react";
import { usePathname } from "next/navigation";

const IntroContext = createContext(true);
export const useInitialIntro = () => useContext(IntroContext);

export function sectionOf(path: string) {
  return path.split("/", 2)[1];
}

const ease = "cubic-bezier(.22,.68,.23,1)";
const visible = { opacity: 1, transform: "translateY(0)" };
type Props = { header: ReactNode; children: ReactNode };
type SectionProps = Props & { section: string };
type State = { initialHome: boolean };
type Layer = { copy: HTMLDivElement; top: number; section: string };
type Snapshot = { layer: Layer; start: typeof visible; mark?: DOMRect };

function currentFrame(element: Element) {
  const { opacity, transform } = getComputedStyle(element);
  return { opacity: Number(opacity), transform };
}

function copyContent(page: HTMLDivElement) {
  // Import into an inert document so the comments widget cannot start a
  // second session or load an iframe while we prepare the outgoing frame.
  const buffer = document.createElement("template").content.ownerDocument;
  const copy = buffer.importNode(page, true);
  copy.removeAttribute("class");
  copy.querySelectorAll("script, iframe, dialog, giscus-widget").forEach(node => node.remove());
  // Strip page anchors but retain the gradients, mask and stars referenced
  // inside the notes illustration while it fades out.
  copy.querySelectorAll("[id]:not(svg *)").forEach(node => node.removeAttribute("id"));

  // DOM copies omit canvas pixels and running animations. Keep the visible
  // orbit or cat scene even if a second navigation interrupts the intro.
  const scene = ".cat-stage canvas, canvas.nr-orbit";
  const canvas = page.querySelector<HTMLCanvasElement>(scene);
  if (canvas) copy.querySelector<HTMLCanvasElement>(scene)?.getContext("2d")?.drawImage(canvas, 0, 0);
  if (!page.querySelector(".editorial-hero")) return copy;
  for (const selector of [".editorial-hero h1", ".hero-intro", ".hero-actions", ".hero-note"]) {
    const source = page.querySelector(selector);
    const target = copy.querySelector<HTMLElement>(selector);
    if (source && target) Object.assign(target.style, currentFrame(source));
  }
  return copy;
}

// Read the old DOM only when React is about to commit the new route.
// Navigation, including a slow fetch, never suspends document rendering.
class SectionMotion extends Component<SectionProps, State, Snapshot | null> {
  state = { initialHome: this.props.section === "" };
  private page = createRef<HTMLDivElement>();
  private outgoing = createRef<HTMLDivElement>();
  private lift?: Animation;
  private leave?: { layer: Layer; animation: Animation };

  static getDerivedStateFromProps({ section }: SectionProps, { initialHome }: State) {
    return initialHome && section ? { initialHome: false } : null;
  }

  getSnapshotBeforeUpdate(previous: SectionProps): Snapshot | null {
    const page = this.page.current;
    if (previous.section === this.props.section || !page?.animate) return null;

    const header = page.previousElementSibling;
    const mark = header?.querySelector(".navigation-line")?.getBoundingClientRect();
    const start = currentFrame(page);
    // A second click may arrive before the new content is visible. Keep
    // whichever layer is more visible instead of fading out a blank page.
    if (this.leave) {
      const { layer } = this.leave;
      const frame = currentFrame(layer.copy);
      if (frame.opacity > start.opacity) return { layer, start: frame, mark };
    }
    const copy = copyContent(page);
    copy.style.top = `-${window.scrollY}px`;
    const top = header?.getBoundingClientRect().bottom ?? 0;
    return { layer: { copy, top, section: previous.section }, start, mark };
  }

  componentDidUpdate(_previous: SectionProps, _state: State, snapshot?: Snapshot | null) {
    const page = this.page.current;
    const outgoing = this.outgoing.current;
    if (!snapshot || !page || !outgoing) return;

    this.lift?.cancel();
    this.leave?.animation.cancel();
    this.leave = undefined;
    const mark = page.previousElementSibling?.querySelector(".navigation-line");
    if (mark && snapshot.mark) {
      const { left, top } = mark.getBoundingClientRect();
      const offset = `${snapshot.mark.left - left}px ${snapshot.mark.top - top}px`;
      mark.animate([{ translate: offset }, { translate: "0 0" }], { duration: 280, easing: ease });
    }

    // Only the content and footer overlap. Clip the old scroll position
    // below the sticky header without disturbing either live canvas.
    const { layer, start } = snapshot;
    if (layer.section === this.props.section) {
      outgoing.replaceChildren();
      this.lift = page.animate([start, visible], { duration: 145.6, easing: ease });
      return;
    }
    const { copy, top } = layer;
    outgoing.style.top = `${top}px`;
    if (copy.parentNode !== outgoing) outgoing.replaceChildren(copy);
    const animation = copy.animate([
      start,
      { opacity: 0, transform: "translateY(-7px)" },
    ], { duration: 123.2, easing: "cubic-bezier(.36,0,.75,.48)", fill: "forwards" });
    this.leave = { layer, animation };
    animation.onfinish = animation.oncancel = () => {
      if (this.leave?.animation !== animation) return;
      this.leave = undefined;
      copy.remove();
    };
    // Keep the real geometry during history scroll restoration. Apply the
    // 15px offset only when the lift starts, 21% (58.8ms) into the motion.
    this.lift = page.animate([
      { opacity: 0, transform: "none", easing: "step-end" },
      { opacity: 0, transform: "translateY(15px)", offset: 0.21, easing: ease },
      visible,
    ], { duration: 280 });
  }

  render() {
    const { header, children, section } = this.props;
    return <>
      {header}
      <IntroContext.Provider value={this.state.initialHome || section === "animation-demo"}>
        <div className="public-site__content" ref={this.page}>{children}</div>
      </IntroContext.Provider>
      <div className="public-site__outgoing" ref={this.outgoing} inert aria-hidden="true" />
    </>;
  }
}

export function SectionTransition(props: Props) {
  return <SectionMotion {...props} section={sectionOf(usePathname())} />;
}
