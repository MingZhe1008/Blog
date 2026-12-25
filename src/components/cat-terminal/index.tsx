"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { GitBranch, Moon, Workflow } from "lucide-react";
import { useLocale } from "next-intl";
import { useTheme } from "next-themes";
import { getFrame, type Scene } from "./scenes";
import { startPlayback } from "./playback";
import "./terminal.css";

const zh = {
  scenes: ["结对编程", "并行猫队", "午夜调试"],
  roles: ["索引猫", "检索猫", "评测猫"],
  cat: "夜班小猫",
  pet: "摸摸",
  reply: "向你挥了挥爪。",
};
const en = {
  scenes: ["Pair programming", "Parallel agents", "Midnight debugging"],
  roles: ["Index cat", "Search cat", "Test cat"],
  cat: "Night shift cat",
  pet: "Pet the ",
  reply: " waves at you.",
};

export function CatTerminal() {
  const english = useLocale() === "en";
  const { resolvedTheme } = useTheme();
  const [scene, setScene] = useState<Scene>(0);
  const [frame, setFrame] = useState(() => getFrame(0, 0, false, english));
  const [waving, setWaving] = useState<number | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const options = useRef({ english, light: false });
  const copy = english ? en : zh;
  const labels = scene === 1 ? copy.roles : [copy.cat];

  // Pick after hydration. A second visit via the home link keeps the original navigation.
  useLayoutEffect(() => {
    let current = Math.floor(Math.random() * 3) as Scene;
    setScene(current);
    const revisit = () => {
      current = ((current + 1 + Math.floor(Math.random() * 2)) % 3) as Scene;
      setScene(current);
    };
    window.addEventListener("blog:home-revisit", revisit);
    return () => window.removeEventListener("blog:home-revisit", revisit);
  }, []);

  useLayoutEffect(() => {
    options.current.english = english;
    options.current.light = resolvedTheme === "light";
  }, [english, resolvedTheme]);

  useLayoutEffect(() => {
    setWaving(null);
    return startPlayback(canvas.current!, scene, options.current, setFrame, setWaving);
  }, [scene]);

  return (
    <aside className="hero-note cat-terminal" aria-label={copy.scenes[scene]} data-scene={scene}>
      <div className="cat-bar">
        <span className="cat-prompt" aria-hidden="true">&gt;_</span>
        <strong>Codex</strong><span>~/blog</span>
        <span className="cat-meta">
          {scene === 0 && <><GitBranch size={14} aria-hidden />main</>}
          {scene === 1 && <><Workflow size={14} aria-hidden />3 agents</>}
          {scene === 2 && <><Moon size={14} aria-hidden />{frame.late ? "00:00" : "23:59"}</>}
        </span>
      </div>
      <div className="cat-stage">
        <canvas ref={canvas} width={800} height={300} aria-hidden="true" />
        {labels.map((label, i) => (
          <button key={i} type="button" className="cat-target" aria-label={copy.pet + label} />
        ))}
      </div>
      <span className="sr-only" role="status">{waving !== null && labels[waving] && labels[waving] + copy.reply}</span>
      <div className="cat-log" aria-live="off">
        {frame.rows.map((row, i) => (
          <div className="cat-row" data-tone={row.tone} key={i}>
            <span className="cat-prefix" aria-hidden="true">{row.prefix}</span>
            {row.role && <span className="cat-role">{row.role}</span>}
            <span className={row.draft ? "cat-draft" : undefined}>{row.text}</span>
            {row.time && <span className="cat-timer">{row.time}</span>}
          </div>
        ))}
      </div>
    </aside>
  );
}
