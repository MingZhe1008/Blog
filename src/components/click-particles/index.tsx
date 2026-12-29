"use client";

import { useEffect, useRef } from "react";
import { createPainter } from "./paint";
import { prepareReadingMargins } from "../reading-fades";
import { preventStraySelection, resolveBurst, type Burst } from "./target";

const lifetime = { star: 960, paw: 1100 };
const maxBursts = 9;

// Draw just the area around a click, independent of the full-screen WebGL background.
function startBurst(layer: HTMLElement, burst: Burst) {
  const canvas = document.createElement("canvas");
  // Prefer software rasterization for this tiny, short-lived canvas. Compiling
  // the particle gradients on the GPU can stall the first navigation frame.
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const { kind, x, y, scale } = burst;
  const size = Math.ceil(224 * scale);
  const pixels = Math.ceil(size * Math.min(2.5, window.devicePixelRatio || 1));
  canvas.width = canvas.height = pixels;
  canvas.style.width = canvas.style.height = size + "px";
  canvas.style.left = x + "px";
  canvas.style.top = y + "px";
  canvas.dataset.effect = kind;
  layer.append(canvas);
  const paint = createPainter(kind);
  const start = performance.now();
  const ratio = scale * pixels / size;

  return {
    canvas,
    draw(now: number, light: boolean) {
      const progress = (now - start) / lifetime[kind];
      if (progress >= 1) return false;
      ctx.clearRect(0, 0, pixels, pixels);
      ctx.save();
      ctx.setTransform(ratio, 0, 0, ratio, pixels / 2, pixels / 2);
      paint(ctx, progress, light);
      ctx.restore();
      return true;
    },
  };
}

export function ClickParticles() {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = layer.current!;
    const site = container.parentElement!;
    prepareReadingMargins(site);
    const active: NonNullable<ReturnType<typeof startBurst>>[] = [];
    const controller = new AbortController();
    const options = { signal: controller.signal, passive: true };
    let frame = 0;
    let down: { x: number; y: number } | null = null;

    function draw() {
      frame = 0;
      const now = performance.now();
      const light = document.documentElement.classList.contains("light");
      for (let i = active.length - 1; i >= 0; i--) {
        if (!active[i].draw(now, light)) {
          active[i].canvas.remove();
          active.splice(i, 1);
        }
      }
      if (active.length) frame = requestAnimationFrame(draw);
    }

    function clear() {
      cancelAnimationFrame(frame);
      frame = 0;
      down = null;
      active.length = 0;
      container.replaceChildren();
    }

    // Selection starts on mousedown. Leave pointer and click events untouched.
    site.addEventListener("mousedown", preventStraySelection, { signal: controller.signal });
    // A native click follows a completed tap, never the start of a swipe.
    site.addEventListener("pointerdown", e => {
      if (e.isPrimary && e.button === 0) down = { x: e.clientX, y: e.clientY };
    }, options);
    site.addEventListener("pointercancel", () => { down = null; }, options);
    site.addEventListener("click", e => {
      const start = down;
      down = null;
      if (start && e.detail && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 13) return;
      const burst = resolveBurst(e, window.innerWidth);
      if (!burst) return;
      const animation = startBurst(container, burst);
      if (!animation) return;
      if (active.length >= maxBursts) active.shift()!.canvas.remove();
      active.push(animation);
      if (!frame) draw();
    }, options);
    document.addEventListener("visibilitychange", clear, options);
    window.addEventListener("resize", clear, options);
    window.addEventListener("pagehide", clear, options);
    return () => {
      controller.abort();
      clear();
    };
  }, []);

  return <div className="click-particles" ref={layer} aria-hidden="true" />;
}
