import type { ParticleKind } from "./paint";

// The stage resolves body, paw and tail hits before the same click bubbles to the site.
const catClicks = new WeakMap<MouseEvent, HTMLButtonElement>();

export function markCatClick(event: MouseEvent, button: HTMLButtonElement) {
  catClicks.set(event, button);
}

export type Burst = { kind: ParticleKind; x: number; y: number; scale: number };

export function resolveBurst(event: MouseEvent, width: number): Burst | null {
  if (event.button !== 0) return null;
  const scale = width < 510 ? .89 : width < 810 ? .96 : 1;
  const cat = catClicks.get(event);
  if (cat) {
    const stage = cat.parentElement!.getBoundingClientRect();
    const box = cat.getBoundingClientRect();
    const center = box.left + box.width / 2;
    // Float just above this cat, toward the middle of the stage to keep its face clear.
    const shift = stage.width * (center > stage.left + stage.width / 2 ? -.068 : .068);
    const y = stage.top + Math.max(16, stage.height * .145);
    return { kind: "paw", x: center + shift, y, scale: scale * .8 };
  }

  // Keyboard activations have no pointer position. The cat case above has its own anchor.
  if (!event.detail || !(event.target instanceof Element)) return null;
  if (event.target.closest("[data-reading-surface], input, textarea, select, [contenteditable=true], .search-trigger, .search-overlay, .theme-toggle")) return null;
  const compact = event.target.closest(".site-header, .cat-terminal");
  return { kind: "star", x: event.clientX, y: event.clientY, scale: scale * (compact ? .8 : 1.12) };
}
