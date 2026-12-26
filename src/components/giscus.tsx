"use client";

import Giscus from "@giscus/react";
import { useLocale } from "next-intl";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";

export function GiscusComments() {
  const { resolvedTheme } = useTheme();
  const en = useLocale() === "en";
  const container = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "slow" | "ready">("loading");

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setAttempt(1);
    }, { rootMargin: "360px" });
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!attempt) return;
    // A blocked cross-origin iframe can still fire load. Wait for the widget's own size report.
    const timer = window.setTimeout(() => setState("slow"), 12000);
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== "https://giscus.app" || !event.data?.giscus?.resizeHeight) return;
      const frame = container.current?.querySelector("giscus-widget")?.shadowRoot?.querySelector("iframe");
      if (!frame || frame.contentWindow !== event.source) return;
      window.clearTimeout(timer);
      setState("ready");
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
  }, [attempt]);

  return <div className="comment-thread" ref={container}>
    {state !== "ready" && <p role="status">
      {state === "loading" ? (en ? "Loading comments…" : "正在加载留言…") : <>
        {en ? "Comments are taking longer to load." : "留言加载时间较长。"}
        <button type="button" onClick={() => { setState("loading"); setAttempt(value => value + 1); }}>
          {en ? "Reload comments" : "重新加载留言"}
        </button>
      </>}
    </p>}
    {attempt > 0 && <Giscus
      key={attempt}
      repo="MingZhe1008/Blog"
      repoId="R_kgDOTlgJYQ"
      category="Announcements"
      categoryId="DIC_kwDOTlgJYc4DCM1N"
      mapping="pathname"
      strict="0"
      reactionsEnabled="1"
      emitMetadata="0"
      inputPosition="bottom"
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      lang={en ? "en" : "zh-CN"}
      loading="eager"
    />}
  </div>;
}
