"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus, PenLine, Quote } from "lucide-react";
import { Button, Status, Heading, Filters, Empty, useEnglish, useLibrary } from "./admin-ui";
import { AdminForm, FormField } from "./admin-form";
import { saveReadingExcerpt } from "@/server-actions/reading-excerpts";
import type { ExcerptInput, ReadingExcerpt } from "@/lib/reading-excerpts";

function Passage({ text, source }: Pick<ReadingExcerpt, "text" | "source">) {
  const en = useEnglish();
  const id = useId();
  const quote = useRef<HTMLQuoteElement>(null);
  const [expanded, toggle] = useState(false);
  const [long, showToggle] = useState(false);
  useEffect(() => {
    const el = quote.current!;
    const measure = () => showToggle(el.scrollHeight > parseFloat(getComputedStyle(el).lineHeight) * 3 + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);
  return (
    <div className="body passage">
      <blockquote id={id} className={expanded ? undefined : "clamped"} ref={quote}>{text}</blockquote>
      <div className="passage-meta">
        <p>— {source}</p>
        {long && (
          <button className="textlink sm" aria-expanded={expanded} aria-controls={id} onClick={() => toggle(!expanded)}>
            {expanded ? (en ? "Collapse" : "收起") : en ? "Read more" : "展开全文"}
          </button>
        )}
      </div>
    </div>
  );
}

export function ExcerptsManager({ excerpts }: { excerpts: ReadingExcerpt[] }) {
  const router = useRouter();
  const t = useTranslations("excerpts"),
    error = useTranslations("notes"),
    en = useEnglish(),
    lib = useLibrary();
  const [editing, set] = useState<ExcerptInput>(),
    [message, report] = useState("");
  const pool = excerpts.filter((e) => lib.matches(e.text, e.source)),
    live = pool.filter((e) => e.enabled).length;
  const rows = pool.filter((e) => !lib.filter || lib.filter === (e.enabled ? 1 : 2));
  function edit(e: ExcerptInput) {
    set(e);
    report("");
  }
  return (
    <>
      <Heading
        lib={lib}
        title={t("title")}
        count={excerpts.length}
        unit={en ? "excerpts" : "条"}
        placeholder={en ? "Search text or source" : "搜索摘录或出处"}
        action={
          <Button className="major" onPress={() => edit({ text: "", source: "", enabled: true })}>
            <Plus />
            {t("new")}
          </Button>
        }
      />
      <div className="ctl">
        <Filters
          lib={lib}
          labels={[en ? "All" : "全部", t("active"), t("inactive")]}
          counts={[pool.length, live, pool.length - live]}
        />
      </div>
      {message && <p role="status">{message}</p>}
      {!rows.length ? (
        <Empty lib={lib} message={t("empty")} />
      ) : (
        <section className="glass feed">
          {rows.map((e) => (
            <article key={e.id}>
              <Quote />
              <Passage text={e.text} source={e.source} />
              <div className="tools">
                <Status live={e.enabled}>{t(e.enabled ? "active" : "inactive")}</Status>
                <button className="soft sm" onClick={() => edit(e)}>
                  <PenLine />
                  {en ? "Edit" : "编辑"}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
      {editing && (
        <AdminForm
          title={t(editing.id ? "edit" : "new")}
          save={t("save")}
          close={() => set(undefined)}
          onSave={async () => {
            const result = await saveReadingExcerpt(editing);
            if (result.error) return error(result.error);
            report(result.refreshPending ? error("refreshPending") : t("saved"));
            set(undefined);
            if (result.refreshPending) router.refresh();
          }}
        >
          <label className="field">
            <span className="spread">
              {t("text")}
              <span className="sub">{editing.text.length} / 2000</span>
            </span>
            <FormField
              name="text"
              rows={6}
              maxLength={2000}
              required
              value={editing.text}
              onValue={(text) => set({ ...editing, text })}
            />
          </label>
          <label className="field">
            {t("source")}
            <FormField
              name="source"
              required
              maxLength={200}
              value={editing.source}
              onValue={(source) => set({ ...editing, source })}
            />
          </label>
          <label className="check switch">
            <input
              type="checkbox"
              checked={editing.enabled}
              onChange={(e) => set({ ...editing, enabled: e.target.checked })}
            />
            {t("enabled")}
          </label>
        </AdminForm>
      )}
    </>
  );
}
