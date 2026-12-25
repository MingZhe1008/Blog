// The pixel grid, interactive targets and pointer coordinates all use this space.
const WIDTH = 160;
const HEIGHT = 60;
const tau = Math.PI * 2;
const { abs, cos, sin } = Math;

function clamp(n: number) {
  return Math.min(1, Math.max(0, n));
}

function smooth(n: number) {
  const x = clamp(n);
  return x * x * (3 - 2 * x);
}

const darkInk = {
  silver: "#dfe2ee",
  grey: "#a6afc4",
  slate: "#707a91",
  shadow: "#3c435a",
  black: "#101322",
  white: "#fbfbff",
  pearl: "#c3c9de",
  steel: "#8b93aa",
  navy: "#24293e",
  heart: "#dfe2ee",
  sparkle: "#fbfbff",
  sleep: "#c3c9de",
  cursor: "#fbfbff",
  alarm: "#dfe2ee",
  blush: "#d3a8ba",
  paleBlush: "#d0bfce",
  pawFur: "#fbfbff",
  paw: "#c8a2b4",
  smallPaw: "#b68398",
};

type Tone = keyof typeof darkInk;

// Keep the screens dark and the eye highlights white on both backgrounds.
const lightInk: typeof darkInk = {
  ...darkInk,
  silver: "#99a5bb",
  grey: "#77849b",
  slate: "#535e76",
  shadow: "#343d52",
  black: "#161c2d",
  white: "#ffffff",
  pearl: "#d6ddec",
  steel: "#818da6",
  navy: "#242d43",
  heart: "#555e79",
  sparkle: "#4a546b",
  sleep: "#596782",
  cursor: "#4a546b",
  alarm: "#4a546b",
  blush: "#8a435f",
  pawFur: "#aeb9cc",
  paw: "#864568",
  smallPaw: "#793b58",
};

export type Cat = {
  button: HTMLButtonElement;
  spots: [number, number, number][];
  elapsed: number;
  dx: number;
  dy: number;
  bounds: string;
  reaction: number;
  active: boolean;
  wake: boolean;
  bounce: number;
  wave: number;
  squint: boolean;
};

export function createCat(button: HTMLButtonElement): Cat {
  return {
    button,
    spots: [],
    elapsed: 2,
    dx: 0,
    dy: 0,
    bounds: "",
    reaction: 1,
    active: false,
    wake: false,
    bounce: 0,
    wave: 0,
    squint: false,
  };
}

type Pointer = { x: number; y: number; recent: boolean } | null;

export function drawCats(
  g: CanvasRenderingContext2D,
  scene: 0 | 1 | 2,
  frame: { states: readonly string[]; late: boolean },
  time: number,
  dt: number,
  reduce: boolean,
  light: boolean,
  cats: Cat[],
  point: Pointer,
): void {
  const art = artboard(g, time, reduce, light ? lightInk : darkInk, cats, point, dt);
  if (scene === 1) trio(art, frame.states);
  else office(art, frame.states[0], scene === 2, frame.late);
}

type Artboard = ReturnType<typeof artboard>;

function artboard(
  g: CanvasRenderingContext2D,
  seconds: number,
  reduce: boolean,
  ink: typeof darkInk,
  cats: Cat[],
  point: Pointer,
  dt: number,
) {
  const scaleX = g.canvas.width / WIDTH,
    scaleY = g.canvas.height / HEIGHT;
  g.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  g.clearRect(0, 0, WIDTH, HEIGHT);
  const t = reduce ? 1.2 : seconds,
    rt = (t * tau) / 6;
  function px(x: number, y: number, w: number, h: number, k: Tone) {
    g.fillStyle = ink[k];
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function rope(x1: number, y1: number, x2: number, y2: number, k: Tone, w = 1) {
    const n = Math.ceil(Math.max(abs(x2 - x1), abs(y2 - y1)));
    for (let i = 0; i <= n; i++)
      px(x1 + ((x2 - x1) * i) / (n || 1), y1 + ((y2 - y1) * i) / (n || 1), w, w, k);
  }
  function star(x: number, y: number, i: number) {
    const pulse = cos(rt * 1.5 + i * 2.9);
    if (pulse < -0.36) {
      px(x, y, 1, 1, "steel");
      return;
    }
    const n = pulse > 0.68 ? 2 : 1;
    px(x - n, y, n * 2 + 1, 1, "grey");
    px(x, y - n, 1, n * 2 + 1, "grey");
    px(x, y, 1, 1, "sparkle");
  }
  function icon(x: number, y: number, kind: string, k: Tone) {
    if (kind === "done") {
      rope(x - 4, y, x - 1, y + 3, k, 2);
      rope(x - 1, y + 3, x + 4, y - 3, k, 2);
    } else if (kind === "waiting") {
      for (let j = 0; j < 8; j++) {
        const theta = (j * tau) / 8;
        const stage = (8 + Math.floor(t * 6) - j) % 8;
        px(
          x + 4 * cos(theta),
          y + 4 * sin(theta),
          2,
          2,
          (["white", "silver", "pearl", "steel", "slate", "shadow", "shadow", "navy"] as const)[stage],
        );
      }
    }
  }
  function zzz(x: number, y: number) {
    for (let k = 0; k < 2; k++) {
      const x0 = Math.round(x + k * 6),
        y0 = Math.round(y - k * 5 - sin(t * 2.6 - k));
      const v = k ? "slate" : "sleep";
      px(x0, y0, 4, 1, v);
      px(x0 + 2, y0 + 1, 1, 1, v);
      px(x0 + 1, y0 + 2, 1, 1, v);
      px(x0, y0 + 3, 4, 1, v);
    }
  }
  function heart(x: number, y: number) {
    px(x + 1, y, 2, 1, "heart");
    px(x + 5, y, 2, 1, "heart");
    px(x, y + 1, 8, 2, "heart");
    px(x + 1, y + 3, 6, 1, "heart");
    px(x + 2, y + 4, 4, 1, "heart");
    px(x + 3, y + 5, 2, 1, "heart");
  }
  function desk() {
    px(11, 54, 138, 1, "slate");
    px(20, 56, 14, 1, "shadow");
    px(130, 56, 9, 1, "shadow");
    px(39, 57, 44, 1, "shadow");
    px(91, 57, 28, 1, "shadow");
  }
  // Mirror the hit area with the scene in the midnight sequence.
  function locate(cat: Cat, x: number, y: number, w: number, h: number) {
    const m = g.getTransform();
    const left = (m.e + m.a * (m.a < 0 ? x + w : x)) / scaleX,
      top = (m.f + m.d * y) / scaleY;
    const key = [left, top, w, h].join(",");
    if (cat.bounds !== key) {
      const button = cat.button;
      button.style.left = (100 * left) / WIDTH + "%";
      button.style.top = (100 * top) / HEIGHT + "%";
      button.style.width = (100 * w) / WIDTH + "%";
      button.style.height = (100 * h) / HEIGHT + "%";
      cat.bounds = key;
    }
  }
  // Track paws and tails extending beyond the main button.
  function spot(cat: Cat, x: number, y: number, r: number) {
    const m = g.getTransform();
    cat.spots.push([(m.a * x + m.e) / scaleX, (m.d * y + m.f) / scaleY, r]);
  }
  function face(
    cat: Cat,
    cx: number,
    cy: number,
    small: boolean,
    closed: boolean,
    smile: boolean,
    surprise: boolean,
    shade: Tone = "black",
  ) {
    const m = g.getTransform();
    const vx = point ? (point.x * scaleX - m.e) / m.a - cx : 0;
    const vy = point ? (point.y * scaleY - m.f) / m.d - cy : 0;
    const radius = Math.max(11, Math.hypot(vx, vy) * 0.84);
    const limit = (v: number) => Math.max(-1, Math.min(v, 1));
    const follow = reduce ? 1 : 1 - Math.exp(-dt / 0.064);
    cat.dx += (limit(vx / radius) - cat.dx) * follow;
    cat.dy += (limit(vy / radius) - cat.dy) * follow;
    const dx = Math.round(cat.dx * 1.92),
      dy = Math.round(cat.dy * 1.38);
    for (let j = 0; j < 2; j++) {
      const x = cx + (j ? 1 : -1) * (small ? 5 : 5.5);
      if (closed) {
        px(x - 2, cy + 1, 4, 1, shade);
        continue;
      }
      if (smile) {
        px(x - 1.5, cy - 1, 3, 1, shade);
        px(x - 2.5, cy, 1, 1, shade);
        px(x + 1.5, cy, 1, 1, shade);
        continue;
      }
      const r = surprise ? 4 : 3;
      const base = shade === "white" ? "pearl" : "white";
      px(x - r - 0.5, cy - r + 1, 2 * r + 1, 2 * r - 2, base);
      px(x - r + 0.5, cy - r, 2 * r - 1, 2 * r, base);
      const pupil = surprise ? 4 : 3;
      const sx = Math.round(x - pupil / 2) + dx,
        sy = Math.round(cy - 2 + dy);
      px(sx, sy, pupil, 4, "black");
      px(sx + 1, sy, 1, 1, "white");
    }
    if (cat.active) {
      const blush = shade === "white" ? "paleBlush" : "blush";
      px(cx - 9, cy + 3, 3, 1, blush);
      px(cx + 6, cy + 3, 3, 1, blush);
    }
  }
  function affection(cat: Cat, x: number, y: number) {
    const q = cat.reaction;
    if (!cat.active) return;
    g.save();
    if (reduce) {
      heart(x - 4, y);
      g.restore();
      return;
    }
    const rise = (1 - (1 - q) ** 2) * 11;
    const hy = Math.max(1, y + 7 - rise);
    g.globalAlpha = 1 - smooth((q - 0.72) / 0.28);
    heart(x - 4 + 1.5 * sin(q * tau), hy);
    for (let j = 0; j < 4; j++) {
      const k = clamp((q - 0.045 * j) / 0.82),
        side = j % 2 ? 1 : -1;
      const xx = x + side * (5 + 12 * k),
        yy = hy + 4 + (j < 2 ? 6 : -5) * sin(Math.PI * k);
      if (k > 0 && k < 0.98) {
        px(xx, yy, 1, 1, "heart");
        if (k > 0.17 && k < 0.74) {
          px(xx - 1, yy, 3, 1, "sleep");
          px(xx, yy - 1, 1, 3, "sparkle");
        }
      }
    }
    g.restore();
  }
  for (const cat of cats) {
    cat.spots.length = 0;
    cat.reaction = clamp(cat.elapsed / 1.55);
    cat.active = cat.reaction < 1;
    cat.wake = cat.active || Boolean(point && point.recent);
    cat.bounce = reduce
      ? 0
      : Math.round(
          2 * sin(Math.PI * clamp(cat.reaction * 8)) -
            4 * sin(Math.PI * clamp((cat.reaction - 0.1) * 2.96)),
        );
    cat.wave = reduce ? 0 : smooth(cat.reaction / 0.16) * (1 - smooth((cat.reaction - 0.62) / 0.24));
    cat.squint = cat.active && (reduce || cat.reaction < 0.47);
  }
  return { t, rt, g, px, rope, star, icon, zzz, heart, desk, face, affection, cats, locate, spot };
}
function office(a: Artboard, mode: string, midnight: boolean, late: boolean) {
  const { t, rt, g, px, rope, star, icon, zzz, heart, desk, face, affection, cats, locate, spot } = a;
  const cat = cats[0];
  const wait = (mode === "waiting" || mode === "asleep") && !cat.wake,
    bad = mode === "failed",
    good = mode === "done",
    busy = mode === "writing" && !cat.active;
  const blink = wait || (!cat.active && !bad && (t % 3.64 < 0.14 || abs((t % 7) - 5.1) < 0.078));
  const step = Math.floor(t * 10);
  const happy = cat.squint || (good && !cat.wake && t % 1.8 < 0.58);
  if (midnight) {
    g.save();
    g.translate(WIDTH, 0);
    g.scale(-1, 1);
    px(10, 5, 25, 40, "shadow");
    px(11, 6, 23, 38, "black");
    for (let k = 0; k < 7; k++) {
      const height = [7, 11, 6, 5, 10, 12, 6][k];
      px(11 + k * 3, 44 - height, 3, height, "navy");
      px(12 + k * 3, 46 - height, 1, 1, k % 2 ? "steel" : "slate");
    }
    px(24, 5, 1, 39, "shadow");
    px(10, 24, 25, 1, "shadow");
    px(9, 44, 28, 1, "slate");
    star(29, 16, 0);
    star(16, 29, 3);
    px(16, 10, 4, 9, "pearl");
    px(14, 12, 8, 5, "pearl");
    px(15, 11, 6, 7, "pearl");
    px(17, 9, 5, 7, "black");
    px(19, 15, 4, 2, "black");
    star(86, 19, 2);
    star(144, 16, 4);
  } else {
    star(23, 15, 1);
    star(84, 7, 2);
    star(141, 30, 3);
    star(53, 4, 0);
  }
  desk();
  if (!midnight) {
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 9; j++) {
        px(
          23 + i * 4 + sin(t * 2.75 + 0.78 * j + i),
          37 - j + cos(rt * 2) * 1.3,
          1,
          1,
          j > 5 ? "shadow" : "slate",
        );
      }
    px(18, 40, 13, 11, "grey");
    px(19, 51, 11, 2, "slate");
    px(20, 40, 10, 1, "white");
    px(19, 41, 10, 1, "black");
    px(18, 41, 2, 8, "silver");
    px(15, 42, 4, 2, "slate");
    px(14, 43, 2, 5, "grey");
    px(15, 47, 4, 2, "grey");
    px(25, 44, 2, 3, "slate");
  }
  px(40, 11, 35, 1, "silver");
  px(38, 12, 39, 2, "grey");
  px(37, 14, 41, 28, "slate");
  px(38, 14, 35, 28, "silver");
  px(39, 41, 36, 3, "grey");
  px(41, 44, 31, 2, "slate");
  px(40, 14, 31, 24, "slate");
  px(41, 15, 29, 22, bad ? "white" : "black");
  px(76, 16, 1, 12, "shadow");
  px(74, 17, 1, 11, "shadow");
  px(65, 40, 4, 1, "black");
  px(41, 40, 1, 1, "white");
  px(46, 46, 22, 2, "grey");
  px(42, 48, 31, 1, "slate");
  if (midnight && (mode === "clock" || bad || good || mode === "asleep")) {
    const hm = late ? "00:00" : "23:59";
    const glyphs: Record<string, string> = {
      "0": "75557",
      "2": "71747",
      "3": "71717",
      "5": "74717",
      "9": "75717",
      ":": "02020",
    };
    g.save();
    g.translate(111, 0);
    g.scale(-1, 1);
    for (let i = 0; i < 5; i++)
      for (let row = 0; row < 5; row++)
        for (let j = 0; j < 3; j++) {
          if (Number(glyphs[hm[i]][row]) & (4 >> j))
            px(46 + 4 * i + j, 23 + row, 1, 1, bad ? "black" : "white");
        }
    g.restore();
    if (bad) {
      px(80, 23, 5, 1, "alarm");
      rope(80, 17, 84, 14, "alarm");
      rope(80, 29, 84, 32, "alarm");
    }
  } else if (good || mode === "waiting") {
    icon(55, 25, mode, "white");
  } else {
    for (let r = 0; r < 4; r++) {
      const x = 44 + (r > 0 && r < 3 ? 3 : 0);
      for (let i = 0; i < [14, 13, 18, 8][r]; i++) {
        if ((i === 4 || i === 10) && r !== 3) continue;
        if (((step * 2) % 66) + 8 > r * 11 + i)
          px(x + i, 18 + r * 4, 1, 1, (i + r) % 4 === 0 ? "silver" : "slate");
      }
    }
    if (step % 9 < 6) px(54, 30, 2, 2, "white");
  }
  px(39, 51, 38, 3, "slate");
  px(41, 50, 34, 2, "grey");
  for (let j = 0; j < 10; j++) px(42 + j * 3, 50, 2, 1, "shadow");
  const reach = busy ? Math.pow(0.5 + 0.5 * cos(t * 4), 2) : 0;
  if (busy) px(82 + 5 * cos(t * 4), 34 + 4 * sin(t * 4), 3, 5, "cursor");
  let x1 = 119,
    y1 = 49;
  for (let j = 0; j < 26; j++) {
    const k = j / 25;
    const x = 119 + 18 * sin(k * 2.35) + k * 4 * sin(2 * rt + 2 * k);
    const y =
      49 +
      1.5 * sin(k * 4) -
      k * k * ((wait ? 4 : 14) + 4 * sin(2 * rt) + cat.wave * (5 + 4 * sin(6 * tau * cat.reaction)));
    rope(x1, y1, x, y, j < 22 ? "slate" : "silver", 4);
    if (j < 20) rope(x1, y1, x, y, "grey", 2);
    if (j % 2 === 0) spot(cat, x + 2, y + 2, 3.3);
    x1 = x;
    y1 = y;
  }
  const shift = Math.round(-4 * reach);
  const yoff =
    Math.round(0.65 * cos(2 * rt) + (wait ? 9 : bad && !cat.active ? -5 : good ? -1 : 0) - 3 * reach) +
    cat.bounce;
  if (wait) zzz(124, 13);
  if (bad && !cat.active) {
    px(127, 4, 2, 5, "sparkle");
    px(127, 10, 2, 2, "sparkle");
    px(131, 6, 2, 5, "grey");
    px(131, 12, 2, 2, "grey");
  }
  if (good && !cat.active) heart(125, 6 + sin(rt * 3));
  affection(cat, 132, 10);
  g.save();
  g.translate(shift, yoff);
  const feet = 53 - yoff;
  locate(cat, 96, 10, 29, feet - 9);
  px(104, 31, 16, feet - 31, "grey");
  px(101, 36, 22, feet - 36, "grey");
  px(103, 38, 8, feet - 38, "silver");
  px(120, 39, 5, feet - 39, "slate");
  px(115, feet - 5, 9, 5, "grey");
  px(111, feet - 5, 1, 5, "slate");
  px(97, feet - 1, 11, 2, "silver");
  px(111, feet - 1, 10, 2, "silver");
  if (!wait) {
    px(121, 44, 4, 2, "slate");
    px(118, 40, 5, 2, "slate");
  }
  for (let i = 0; i < 10; i++) {
    px(98, 10 + i, i + 1, 1, "silver");
    px(121 - i, 10 + i, i + 1, 1, "grey");
    if (i > 2 && i < 9) {
      px(100, 11 + i, i - 2, 1, "slate");
      px(122 - i, 11 + i, i - 2, 1, "slate");
    }
  }
  px(99, 17, 22, 2, "silver");
  px(97, 19, 26, 12, "silver");
  px(96, 23, 28, 6, "silver");
  px(99, 31, 22, 3, "silver");
  px(101, 34, 16, 2, "slate");
  px(105, 17, 2, 4, "slate");
  px(109, 17, 2, 6, "grey");
  px(113, 17, 2, 3, "grey");
  px(121, 21, 2, 5, "grey");
  px(118, 26, 6, 2, "grey");
  px(98, 29, 6, 2, "white");
  px(112, 29, 6, 2, "white");
  face(cat, 108, 26, false, blink, happy, bad && !cat.active);
  px(107, 28, 2, 1, "shadow");
  px(106, 29, 1, 1, "shadow");
  px(109, 29, 1, 1, "shadow");
  px(94, 27, 5, 1, "slate");
  px(93, 30, 5, 1, "slate");
  px(118, 28, 8, 1, "slate");
  px(121, 31, 6, 1, "slate");
  const pawX = Math.round(101 - 17 * reach - cat.wave * (15 + 3 * sin(4 * tau * cat.reaction)));
  const pawY = Math.round(
    feet - 5 - reach * 13 - cat.wave * (feet - 32 + 2 * cos(4 * tau * cat.reaction)),
  );
  rope(103, 40, pawX, pawY, "silver", 4);
  px(pawX - 1, pawY, 4, 2, "pawFur");
  if (cat.wave > 0.6) {
    px(pawX - 1, pawY - 1, 6, 5, "pawFur");
    px(pawX + 1, pawY + 1, 2, 2, "paw");
    px(pawX, pawY, 1, 1, "paw");
    px(pawX + 3, pawY, 1, 1, "paw");
  }
  for (let i = 0; i <= 5; i++) spot(cat, 105 + ((pawX - 103) * i) / 5, 42 + ((pawY - 40) * i) / 5, 3);
  g.restore();
  if (midnight) g.restore();
}
function trio(a: Artboard, modes: readonly string[]) {
  const { g, px, rope, t, rt, heart, zzz, star, icon, desk, cats, face, affection, locate, spot } = a;
  desk();
  star(8, 18, 1);
  star(151, 24, 2);
  for (let k = 0; k < 2; k++) {
    const x = 46 + 50 * k;
    for (let j = 0; j < 6; j++) px(x + j * 3, 37, 2, 1, "shadow");
    const done = modes[k] === "done";
    px(x + Math.floor((t * (done ? 12 : 7)) % 16), 36, 2, 2, done ? "grey" : "silver");
  }
  for (let i = 0; i < 3; i++) {
    const state = modes[i],
      cat = cats[i];
    const typing = state === "writing",
      waiting = state === "waiting" && !cat.wake,
      done = state === "done";
    const col = (["silver", "grey", "slate"] as const)[i],
      side = (["grey", "slate", "shadow"] as const)[i],
      eye = i === 2 ? "white" : "black";
    const tt = 2 * rt + i * 1.83;
    g.save();
    g.translate(30 + 50 * i, 0);
    if (cat.active) affection(cat, 0, 4);
    else if (done) heart(-4, 5 + sin(tt));
    else if (waiting) zzz(1, 12);
    else {
      px(-2, 7, 1, 4, "grey");
      px(-4, 9, 1, 2, "grey");
      px(-6, 11, 1, 2, "grey");
      px(2, 7, 1, 4, "grey");
      px(4, 9, 1, 2, "grey");
      px(6, 11, 1, 2, "grey");
      if (cos(tt) > -0.4) px(0, 7, 1, 4, "sparkle");
    }
    for (let j = 0; j < 15; j++) {
      const k = j / 15;
      const x = 11 + 6 * sin(k * 2.1) + 1.6 * k * cos(tt),
        y = 50 - ((waiting ? 3 : 12) + cat.wave * 4) * k * k;
      px(x, y, 3, 3, j < 12 ? side : col);
      if (j % 2 === 0 && x > 13) spot(cat, x + 1, y + 1, 2.4);
    }
    const bob =
      Math.round(waiting ? 4 + 0.5 * sin(tt) : done ? -1 + sin(tt) : 0.8 * cos(tt * 2)) + cat.bounce;
    px(-9, 32, 18, 18, col);
    px(6, 30, 4, 21, side);
    g.save();
    g.translate(0, bob);
    locate(cat, -13, 14, 27, 23 - bob);
    for (let k = 0; k < 7; k++) {
      px(-10, 15 + k, k + 1, 1, col);
      px(10 - k, 15 + k, k + 1, 1, col);
      if (k >= 3 && k < 6) {
        px(-9, 15 + k, k - 1, 1, side);
        px(11 - k, 15 + k, k - 1, 1, side);
      }
    }
    px(-9, 20, 19, 15, col);
    px(-11, 22, 23, 11, col);
    px(-12, 24, 25, 6, col);
    px(-7, 34, 15, 2, side);
    if (i === 0) {
      px(-3, 20, 2, 3, side);
      px(1, 20, 2, 4, side);
      px(5, 20, 2, 3, side);
    }
    if (i === 1) {
      px(1, 20, 8, 4, "silver");
      px(4, 23, 7, 6, "silver");
      px(-5, 30, 11, 4, "silver");
    }
    if (i === 2) {
      px(-6, 30, 12, 4, "grey");
      px(-3, 20, 3, 3, "shadow");
      px(-9, 29, 2, 1, "pearl");
    }
    const closed = waiting || (!cat.active && (t + i * 1.4) % 3.81 < 0.13);
    face(cat, 0.5, 27, true, closed, cat.squint || (done && !cat.wake && sin(tt) > 0.45), false, eye);
    px(0, 29, 1, 1, "black");
    px(-1, 30, 1, 1, "shadow");
    px(1, 30, 1, 1, "shadow");
    px(-14, 28, 5, 1, side);
    px(10, 29, 5, 1, side);
    g.restore();
    px(-14, 37, 29, 15, "slate");
    px(-13, 38, 27, 13, "navy");
    if (done) icon(0, 44, "done", "pearl");
    else if (state === "waiting") icon(0, 44, "waiting", "pearl");
    else {
      rope(-6, 41, -3, 44, "silver");
      rope(-3, 44, -6, 47, "silver");
      if (sin(tt * 2) > -0.5) px(-1, 47, 7, 1, "pearl");
    }
    px(-16, 52, 33, 2, "grey");
    px(-15, 48 + (typing ? 1.3 * cos(tt * 3) : 1), 3, 3, col);
    px(14, 48 + (typing ? 1.3 * sin(tt * 3) : 1), 3, 3, col);
    if (cat.wave > 0) {
      const dir = i === 0 ? 1 : -1;
      const x = dir * (13 + cat.wave * (4 + 1.7 * sin(cat.reaction * 4 * tau))),
        y = 46 - 20 * cat.wave;
      rope(11 * dir - 2, 38, x - 2, y, col, 4);
      px(x - 3, y - 2, 7, 5, col);
      px(x - 2, y - 3, 5, 1, col);
      const pad = i === 2 ? "pearl" : "smallPaw";
      px(x - 1, y, 3, 2, pad);
      px(x - 2, y - 1, 1, 1, pad);
      px(x + 2, y - 1, 1, 1, pad);
      px(x, y - 2, 1, 1, pad);
      for (let k = 0; k < 4; k++) spot(cat, x + ((11 * dir - x) * k) / 4, y + ((39 - y) * k) / 4, 3);
    }
    g.restore();
  }
}
