import { createCat, drawCats } from "./art";
import { getFrame, type Scene } from "./scenes";
import { markCatClick } from "../click-particles/target";

export function startPlayback(
  canvas: HTMLCanvasElement,
  scene: Scene,
  options: { english: boolean; light: boolean },
  display: (frame: ReturnType<typeof getFrame>) => void,
  announce: (cat: number | null) => void,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const stage = canvas.parentElement!;
  const cats = Array.from(stage.querySelectorAll("button"), createCat);
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const controller = new AbortController();
  const { signal } = controller;
  let pointer: { x: number; y: number; since: number } | null = null;
  let time = 0;
  let last = performance.now();
  let request = 0;
  let visible = false;
  let announcing = false;
  let previous: ReturnType<typeof getFrame> | undefined;

  function position(x: number, y: number) {
    const box = canvas.getBoundingClientRect();
    return { x: (x - box.left) * 160 / box.width, y: (y - box.top) * 60 / box.height };
  }

  function paint(dt: number) {
    const idle = pointer ? performance.now() - pointer.since : 0;
    if (idle >= 2000) pointer = null;
    const point = pointer ? { ...position(pointer.x, pointer.y), recent: idle < 1050 } : null;
    time += dt;
    for (const cat of cats) cat.elapsed += dt;
    const frame = getFrame(scene, time, motion.matches, options.english);
    drawCats(ctx!, scene, frame, time, dt, motion.matches, options.light, cats, point);
    if (announcing && !cats.some(cat => cat.active)) {
      announcing = false;
      announce(null);
    }
    // Most frames only move pixels. Do not re-render the terminal log for those.
    const rows = previous?.rows;
    if (!rows || previous?.late !== frame.late || rows.length !== frame.rows.length ||
      frame.rows.some((r, i) => r.text !== rows[i].text || r.prefix !== rows[i].prefix ||
        r.time !== rows[i].time || r.draft !== rows[i].draft || r.role !== rows[i].role || r.tone !== rows[i].tone)) {
      display(frame);
      previous = frame;
    }
  }

  function tick(now: number) {
    const moving = (pointer && now - pointer.since < 450) || cats.some(cat => cat.active);
    const elapsed = now - last;
    if (elapsed >= (motion.matches ? 180 : moving ? 30 : 62)) {
      paint(Math.min(elapsed, 330) / 1000);
      last = now;
    }
    request = requestAnimationFrame(tick);
  }

  function syncVisibility() {
    cancelAnimationFrame(request);
    pointer = null;
    if (signal.aborted || !visible || document.hidden) return;
    last = performance.now();
    request = requestAnimationFrame(tick);
  }

  function release() { pointer = null; }
  window.addEventListener("pointermove", e => {
    if (visible && e.pointerType !== "touch") pointer = { x: e.clientX, y: e.clientY, since: performance.now() };
  }, { signal, passive: true });
  window.addEventListener("pointerout", e => { if (!e.relatedTarget) release(); }, { signal });
  window.addEventListener("pointercancel", release, { signal });
  window.addEventListener("blur", release, { signal });
  document.addEventListener("visibilitychange", syncVisibility, { signal });

  stage.addEventListener("click", e => {
    // Buttons cover the heads and bodies. Only the visible paw and tail extend beyond them.
    const { x, y } = position(e.clientX, e.clientY);
    const index = cats.findIndex(cat => e.target === cat.button ||
      cat.spots.some(([cx, cy, r]) => (cx - x) ** 2 + (cy - y) ** 2 <= r * r));
    if (index < 0) return;
    markCatClick(e, cats[index].button);
    if (cats[index].elapsed < .16) return;
    cats[index].elapsed = 0;
    announcing = true;
    announce(index);
    paint(0);
  }, { signal });

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncVisibility();
  });
  paint(0);
  observer.observe(stage);
  return () => {
    controller.abort();
    observer.disconnect();
    cancelAnimationFrame(request);
  };
}
