import assert from "node:assert/strict";
import test from "node:test";
import { createPainter } from "../src/components/click-particles/paint.ts";
import { markCatClick, resolveBurst } from "../src/components/click-particles/target.ts";

test("the same tail or keyboard click produces a paw above the correct cat", () => {
  const stage = { getBoundingClientRect: () => ({ left: 20, top: 420, width: 320, height: 120 }) };
  for (const [left, detail] of [[50, 1], [150, 0], [260, 1]]) {
    const event = { detail, button: 0, clientX: 0, clientY: 0 };
    const cat = { parentElement: stage, getBoundingClientRect: () => ({ left, width: 54 }) };
    markCatClick(event, cat);
    const burst = resolveBurst(event, 390);
    assert.equal(burst.kind, "paw");
    assert.ok(burst.x > left && burst.x < left + 54);
    assert.ok(burst.y > 420 && burst.y < 440);
    assert.equal(resolveBurst({ detail: 0, button: 0 }, 390), null);
  }
  assert.equal(resolveBurst({ detail: 1, button: 2 }, 1440), null);
});

test("both palettes draw distinct stars and paw pixels on the first frame and finish cleanly", () => {
  for (const light of [false, true]) {
    for (const kind of ["star", "paw"]) {
      const paint = createPainter(kind);
      let dots = 0;
      const colors = [];
      const noop = () => {};
      const gradient = () => ({ addColorStop: noop });
      const ctx = {
        save: noop, restore: noop, translate: noop, scale: noop, rotate: noop,
        beginPath: noop, moveTo: noop, lineTo: noop, bezierCurveTo: noop,
        stroke: noop, fill: noop, arc() { dots++; },
        createLinearGradient: gradient, createRadialGradient: gradient,
        fillRect() { if (this.globalAlpha > 0) colors.push(this.fillStyle); },
      };
      paint(ctx, 0, light);
      if (kind === "star") assert.ok(dots > 20);
      else assert.ok(colors.includes(light ? "#725bb2" : "#fafbff"));
      dots = colors.length = 0;
      paint(ctx, 1, light);
      assert.equal(dots + colors.length, 0);
    }
  }
});
