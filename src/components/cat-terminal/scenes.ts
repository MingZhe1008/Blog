export type Scene = 0 | 1 | 2;

export type Row = {
  prefix: string;
  text: string;
  tone?: string;
  time?: string;
  draft?: boolean;
  role?: string;
};

type Frame = { states: string[]; late: boolean; rows: Row[] };
type Copy = string | readonly [zh: string, en: string];
type Line = readonly [at: number, prefix: string, text: Copy, tone: string, charsPerSecond?: number];
type Step = readonly [at: number, text: Copy, waiting?: boolean];

const spinner = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const generating: Line = [0, "*", ["Codex 正在生成代码…", "Codex is coding…"], "waiting"];
const waiting: Copy = ["等待子进程执行…", "Waiting for child…"];

function local(text: Copy, english: boolean) {
  return typeof text === "string" ? text : text[english ? 1 : 0];
}

function spin(time: number, reduce: boolean) {
  return spinner[reduce ? 0 : Math.floor(time * 9) % spinner.length];
}

function typeText(text: string, elapsed: number, rate: number, reduce: boolean) {
  return reduce || !rate ? text : text.slice(0, Math.floor(elapsed * rate) + 1);
}

function logRows(task: Copy, lines: readonly Line[], time: number, reduce: boolean, english: boolean) {
  const rows: Row[] = [];
  // Keep the prompt and the four newest outputs. Each spinner only lives until the next line.
  for (let i = lines.length - 1; i >= 0 && rows.length < 4; i--) {
    const [at, prefix, copy, tone, rate = 0] = lines[i];
    if (at > time || (tone === "waiting" && rows.length)) continue;
    const age = time - at;
    const source = local(copy, english);
    const text = typeText(source, age, rate, reduce);
    rows.unshift({
      prefix: prefix === "*" ? spin(time, reduce) : prefix,
      text, tone, draft: text.length < source.length,
      time: tone === "waiting" ? Math.floor(age) + "s" : "",
    });
  }
  rows.unshift({ prefix: "›", text: local(task, english) });
  return rows;
}

const pairJobs: { task: Copy; lines: Line[] }[] = [
  {
    task: ["给文章加上预计阅读时长", "Add reading time"],
    lines: [
      [0, "✓", ["已读取 Article.tsx", "Read Article.tsx"], "pass"],
      [0, "·", ["按每分钟 300 字估算", "Estimate at 300 wpm"], "muted"],
      generating,
      [3.1, "·", ["写入 readTime.ts", "Write readTime.ts"], "muted"],
      [3.28, "+", "return Math.ceil(n / 300)", "code", 15],
      [5.62, "$", "npm test -- readTime", "cmd", 16],
      [7.55, "*", waiting, "waiting"],
      [11.95, "✓", ["6 项测试通过", "6 tests passed"], "pass"],
      [13.15, "↳", ["约 5 分钟，够我打个盹。", "Five minutes. Nap time!"], "plain", 10],
    ],
  },
  {
    task: ["用 AI 给文章生成摘要", "Summarize posts with AI"],
    lines: [
      [0, "✓", ["已读取文章正文", "Read post content"], "pass"],
      [0, "·", ["提取正文，跳过代码块", "Skip code blocks"], "muted"],
      generating,
      [3.1, "·", ["写入 summary.ts", "Write summary.ts"], "muted"],
      [3.28, "+", "return summarize(text)", "code", 15],
      [5.62, "$", "npm test -- summary", "cmd", 16],
      [7.55, "*", waiting, "waiting"],
      [11.95, "✓", ["4 项测试通过", "4 tests passed"], "pass"],
      [13.15, "↳", ["摘要：用 Codex 并行跑测试。", "Codex tests in parallel."], "plain", 10],
    ],
  },
];

function pair(time: number, reduce: boolean, english: boolean): Frame {
  const { task, lines } = pairJobs[Math.floor(time / 16) % pairJobs.length];
  const t = time % 16;
  const state = t < 1.35 ? "read" : t < 7.55 ? "writing" : t < 11.95 ? "waiting" : "done";
  return { states: [state], late: false, rows: logRows(task, lines, t, reduce, english) };
}

const agents: { role: Copy; steps: Step[] }[] = [
  {
    role: ["索引", "Index"],
    steps: [
      [0, ["正在读取文章目录", "Reading posts"]],
      [1.8, ["将正文拆成小段", "Splitting text"]],
      [4, ["正在生成向量", "Embedding text"]],
      [7.5, ["已写入向量库", "Vectors saved"]],
    ],
  },
  {
    role: ["检索", "Search"],
    steps: [
      [0, ["分析搜索入口", "Checking UI"]],
      [2.4, ["生成检索代码", "Writing code"]],
      [5, ["等待索引", "Awaiting index"], true],
      [7.5, ["接入向量索引", "Linking index"]],
      [10, ["按相关度排序", "Ranking hits"]],
      [12.5, ["已接入搜索框", "Search linked"]],
    ],
  },
  {
    role: ["评测", "Eval"],
    steps: [
      [0, ["准备查询样例", "Making queries"]],
      [3.1, ["等待检索模块", "Awaiting search"], true],
      [12.5, ["运行 8 组查询", "Running tests"]],
      [15.5, ["8 组查询通过", "8 tests passed"]],
    ],
  },
];

function group(t: number, reduce: boolean, english: boolean): Frame {
  const states: string[] = [];
  const rows: Row[] = [{ prefix: "›", text: english ? "Add AI semantic search" : "给博客加上 AI 语义搜索" }];
  const busy = spin(t, reduce);
  for (const { role, steps } of agents) {
    let i = steps.length - 1;
    while (i > 0 && steps[i][0] > t) i--;
    const [at, copy, pending] = steps[i];
    const done = i === steps.length - 1;
    states.push(done ? "done" : pending ? "waiting" : "writing");
    rows.push({
      role: local(role, english),
      prefix: done ? "✓" : pending ? "◌" : busy,
      tone: done ? "pass" : pending ? "muted" : "plain",
      text: typeText(local(copy, english), t - at, 16, reduce),
    });
  }
  const count = states.filter(state => state === "done").length;
  const ready = count === agents.length;
  const status: Copy = t < 1.8 ? ["Codex 正在分派任务", "Assigning tasks"]
    : t < 12.5 ? waiting
    : !ready ? ["等待评测子进程完成…", "Awaiting tests…"]
    : ["语义搜索已就绪", "Search ready"];
  rows.push({
    prefix: ready ? "✓" : busy,
    tone: ready ? "pass" : "waiting",
    text: local(status, english),
    time: count + " / " + agents.length,
  });
  return { states, late: false, rows };
}

const nightTask: Copy = ["18:00 至次日 06:00 启用深色模式", "Dark mode 18:00–06:00"];
const nightLines: Line[] = [
  [0, "✓", ["已读取 theme.ts", "Read theme.ts"], "pass"],
  [0, "·", ["当前时间  23:59", "Local time  23:59"], "muted"],
  generating,
  [2, "·", ["更新夜间判断", "Update night hours"], "muted"],
  [2.35, "+", "return h >= 18", "code", 12],
  [4.35, "$", "npm test -- theme", "cmd", 16],
  [5.9, "*", waiting, "waiting"],
  [8.9, "×", ["00:00 意外切回了浅色", "00:00 switched to light"], "err"],
  [10.4, "›", ["凌晨也算夜班呀。", "Still night!"], "plain", 8],
  [12.6, "*", ["Codex 正在修复跨天判断", "Fixing midnight…"], "waiting"],
  [14.4, "−", "return h >= 18", "minus"],
  [14.65, "+", "return h >= 18 || h < 6", "code", 12],
  [17.8, "*", ["重新测试 24 个整点", "Testing all 24 hours"], "waiting"],
  [20.3, "✓", ["24 项测试全部通过", "All 24 tests passed"], "pass"],
  [21.8, "↳", ["晚安，MingZhe。", "Night, MingZhe."], "plain", 9],
];

function nightState(t: number) {
  if (t < 2.35) return "clock";
  if (t < 5.9) return "writing";
  if (t < 8.9) return "waiting";
  if (t < 12.6) return "failed";
  if (t < 17.8) return "writing";
  if (t < 20.3) return "waiting";
  return t < 22 ? "done" : "asleep";
}

export function getFrame(scene: Scene, time: number, reduce: boolean, english: boolean): Frame {
  if (scene === 0) return pair(time, reduce, english);
  if (scene === 1) return group(time % 19, reduce, english);
  const t = time % 24;
  return {
    states: [nightState(t)], late: t >= 8.9,
    rows: logRows(nightTask, nightLines, t, reduce, english),
  };
}
