export type ParticleKind = "star" | "paw";
type Context = CanvasRenderingContext2D;
type Painter = (ctx: Context, progress: number, light: boolean) => void;

const darkInk = { core: "#fafbff", ice: "#cddfff", violet: "#c2b6ff", blue: "#91c9ff", rose: "#ffccd7" };
const lightInk = { core: "#1b2941", ice: "#3d5484", violet: "#725bb2", blue: "#397aaa", rose: "#bd5271" };
const starTones = ["ice", "core", "ice", "violet", "blue", "core"] as const;
const pawTones = ["violet", "rose", "core", "ice"] as const;
const tau = Math.PI * 2;
const { cos, sin, random, round } = Math;

function clamp(n: number) {
  return Math.min(1, Math.max(0, n));
}

function smooth(n: number, start = 0, end = 1) {
  const t = clamp((n - start) / (end - start));
  return t * t * (3 - 2 * t);
}

function easeOut(t: number) {
  return 1 - (1 - clamp(t)) ** 3;
}

function haze(ctx: Context, x: number, y: number, r: number, color: string, alpha: number, light: boolean) {
  if (alpha < .005 || r < .1) return;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, color);
  glow.addColorStop(.29, color + "65");
  glow.addColorStop(1, color + "00");
  ctx.globalAlpha = clamp(alpha * (light ? .74 : 1));
  ctx.fillStyle = glow;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}

function dot(ctx: Context, x: number, y: number, r: number, color: string, alpha: number) {
  ctx.globalAlpha = clamp(alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fill();
}

function glint(ctx: Context, x: number, y: number, r: number, color: string, alpha: number, angle: number, light: boolean) {
  if (alpha <= .005 || r < .1) return;
  haze(ctx, x, y, 1.85 * r, color, alpha * .26, light);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(r * .77, r);
  ctx.globalAlpha = clamp(alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -1);
  ctx.bezierCurveTo(.065, -.19, .13, -.12, 1, 0);
  ctx.bezierCurveTo(.13, .12, .065, .19, 0, 1);
  ctx.bezierCurveTo(-.065, .19, -.13, .12, -1, 0);
  ctx.bezierCurveTo(-.13, -.12, -.065, -.19, 0, -1);
  ctx.fill();
  ctx.restore();
  dot(ctx, x, y, .125 * r, (light ? lightInk : darkInk).core, alpha);
}

function starlight(): Painter {
  const rotation = (random() - .5) * 1.9;
  const stars = Array.from({ length: 48 }, (_, i) => {
    const angle = tau * (i + random() * .77) / 48 + rotation;
    return {
      angle, dx: cos(angle), dy: sin(angle), distance: random(), depth: random(),
      delay: random(), brightness: random(), phase: random() * tau,
    };
  });

  return (ctx, t, light) => {
    const ink = light ? lightInk : darkInk;
    const pulse = 1 - smooth(t, 0, .44);
    ctx.lineCap = "round";
    if (pulse > 0) {
      haze(ctx, 0, 0, 42, ink.violet, pulse * .22, light);
      ctx.globalAlpha = pulse * .48;
      ctx.strokeStyle = ink.ice;
      ctx.lineWidth = .9;
      ctx.beginPath();
      ctx.arc(0, 0, 4 + easeOut(t * 2.2) * 29, 0, tau);
      ctx.stroke();
    }
    for (let i = 0; i < stars.length; i++) {
      const p = stars[i];
      const v = (t - p.delay * .062) / (.65 + .28 * p.depth);
      if (v <= 0 || v >= 1) continue;
      const distance = (24 + p.distance * 70) * easeOut(v * .99);
      const x = p.dx * distance, y = p.dy * distance + v * v * 10;
      const alpha = (1 - smooth(v)) * (.56 + .44 * p.brightness);
      const color = ink[starTones[i % starTones.length]];
      if (i % 5 === 0) {
        const size = (3 + p.brightness * 7) * (.64 + .36 * sin(v * 11 + p.phase)) * (1 - v * .54);
        glint(ctx, x, y, size, color, alpha * 1.65, p.angle * .08 + v * .34, light);
      } else if (i % 3 === 0) {
        const tail = (3 + p.depth * 28) * (1 - v) ** 2;
        const x0 = x - p.dx * tail, y0 = y - p.dy * tail;
        const streak = ctx.createLinearGradient(x0, y0, x, y);
        streak.addColorStop(0, color + "00");
        streak.addColorStop(.78, color + "bc");
        streak.addColorStop(1, color);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = streak;
        ctx.lineWidth = .78 + p.delay * .56;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x, y);
        ctx.stroke();
        dot(ctx, x, y, .68 + p.brightness * .63, ink.core, alpha);
      } else {
        dot(ctx, x, y, (.63 + 1.12 * p.depth) * (1 - v * .5), color, alpha * 1.24);
        if (p.distance > .69) haze(ctx, x, y, 6, color, .27 * alpha, light);
      }
    }
    glint(ctx, 0, 0, 15 * pulse + 1, ink.core, pulse, .12, light);
    glint(ctx, 0, 0, 8 * pulse, ink.ice, pulse * .68, .9, light);
  };
}

const paw = [
  "000000000000000",
  "000011000110000",
  "000111101111000",
  "000111101111000",
  "011011000110110",
  "111100000001111",
  "111100111001111",
  "011001111100110",
  "000011111110000",
  "000111111111000",
  "001111111111100",
  "001111111111100",
  "000111101111000",
  "000011000110000",
];
const heart = ["01100110", "11111111", "11111111", "01111110", "00111100", "00011000"];

function pixels(ctx: Context, pattern: string[], x: number, y: number, unit: number, color: string, alpha: number) {
  if (alpha <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const left = round(x - pattern[0].length * unit / 2);
  const top = round(y - pattern.length * unit / 2);
  for (let j = 0; j < pattern.length; j++) {
    const row = pattern[j];
    for (let i = 0; i < row.length; i++) {
      if (row[i] === "1") ctx.fillRect(left + i * unit, top + j * unit, unit + .12, unit + .12);
    }
  }
}

function paws(): Painter {
  const sparks = Array.from({ length: 25 }, (_, i) => {
    const angle = tau * (i + random() * .77) / 25;
    return { dx: cos(angle), dy: sin(angle), depth: random(), delay: random() };
  });
  return (ctx, t, light) => {
    const ink = light ? lightInk : darkInk;
    const fade = 1 - smooth(t, .38, .87);
    const pop = easeOut(6 * t);
    const bounce = sin(Math.PI * clamp(t * 4));
    ctx.save();
    ctx.translate(0, -13 * pop - 24 * t * t);
    ctx.scale(.65 + .35 * pop + .1 * bounce, .58 + .42 * pop + .08 * bounce);
    haze(ctx, 0, 0, 33, ink.rose, .17 * fade, light);
    pixels(ctx, paw, 0, 2, 2, ink.violet, fade * .86);
    pixels(ctx, paw, 0, 0, 2, light ? ink.violet : ink.core, fade);
    ctx.restore();

    for (let j = 0; j < 4; j++) {
      const u = clamp((t - j * .04) / (.82 - j * .02));
      const alpha = smooth(u, 0, .11) * (1 - smooth(u, .5, 1));
      const x = (j % 2 ? 1 : -1) * ((j < 2 ? 33 : 51) * easeOut(u * 1.6) + 3 * sin(12 * u));
      // Spread sideways above the ears, leaving the Codex title and clock readable.
      const y = (j < 2 ? -22 : -9) * easeOut(1.5 * u) - 12 * u + j * 2;
      pixels(ctx, heart, x, y, j === 0 ? 2 : 1.5, j === 0 || j === 3 ? ink.rose : ink.ice, alpha);
    }
    for (let i = 0; i < sparks.length; i++) {
      const p = sparks[i];
      const v = clamp((t - .08 * p.delay) / (.63 + p.depth * .35));
      if (v >= .95) continue;
      const r = (23 + p.depth * 52) * easeOut(v);
      const x = round(r * p.dx), y = round(r * p.dy * .55 + 26 * v * v);
      ctx.globalAlpha = 1 - smooth(v, .32, .95);
      ctx.fillStyle = ink[pawTones[i % pawTones.length]];
      if (i % 4 === 1) {
        ctx.fillRect(x - 3, y, 8, 2);
        ctx.fillRect(x, y - 3, 2, 8);
      } else {
        ctx.fillRect(x, y, 2 + p.delay, 2 + p.delay);
      }
    }
  };
}

// Each click owns its trajectories. Skip the empty lead-in so the first frame is recognizable.
export function createPainter(kind: ParticleKind): Painter {
  const paint = kind === "star" ? starlight() : paws();
  const onset = kind === "star" ? .085 : .115;
  return (ctx, progress, light) => {
    if (progress >= 1) return;
    paint(ctx, onset + (1 - onset) * clamp(progress), light);
  };
}
