"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus, PenLine, Quote } from "lucide-react";
import { Button, Status, Heading, Filters, Empty, useEnglish, useLibrary } from "./admin-ui";
import { AdminForm } from "./admin-form";
import { saveReadingExcerpt } from "@/server-actions/reading-excerpts";
import type { ExcerptInput, ReadingExcerpt } from "@/lib/reading-excerpts";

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
              <div className="body">
                <blockquote>{e.text}</blockquote>
                <p className="desc">— {e.source}</p>
              </div>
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
            <textarea
              name="text"
              rows={6}
              maxLength={2000}
              required
              value={editing.text}
              onChange={(e) => set({ ...editing, text: e.target.value })}
            />
          </label>
          <label className="field">
            {t("source")}
            <input
              name="source"
              required
              maxLength={200}
              value={editing.source}
              onChange={(e) => set({ ...editing, source: e.target.value })}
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
