"use client";
import { useEnglish, Button } from "@/components/admin-ui";
export default function ErrorPage({ reset }: { reset: () => void }) {
  const en = useEnglish();
  return (
    <section className="glass form">
      <h2>{en ? "Unable to load this page" : "页面加载失败"}</h2>
      <p role="alert">{en ? "Check your connection and try again." : "请检查连接后重试。"}</p>
      <div>
        <Button className="major" onPress={reset}>
          {en ? "Retry" : "重试"}
        </Button>
      </div>
    </section>
  );
}
