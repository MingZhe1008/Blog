"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, PenLine, Quote } from "lucide-react";
import { Button, Status, Heading, Filters, Empty, useEnglish, useLibrary } from "./admin-ui";
import { AdminForm, FieldIssue } from "./admin-form";
import { saveReadingExcerpt } from "@/server-actions/reading-excerpts";
import type { ReadingExcerpt } from "@/lib/reading-excerpts";

type Edit = Pick<ReadingExcerpt, "text" | "source" | "enabled"> & { id?: number };
export function ExcerptsManager({ excerpts }: { excerpts: ReadingExcerpt[] }) {
  const t = useTranslations("excerpts"),
    error = useTranslations("notes"),
    en = useEnglish(),
    lib = useLibrary();
  const [editing, set] = useState<Edit>(),
    [message, report] = useState("");
  const pool = excerpts.filter((e) => lib.matches(e.text, e.source)),
    live = pool.filter((e) => e.enabled).length;
  const rows = pool.filter((e) => !lib.filter || lib.filter === (e.enabled ? 1 : 2));
  function edit(e: Edit) {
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
        <section className="glass feed excerpt-feed">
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
            const { id, text, source, enabled } = editing;
            const result = await saveReadingExcerpt({ id, text, source, enabled });
            if (result.error) return error(result.error);
            report(t("saved"));
            set(undefined);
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
            <FieldIssue name="text" />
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
            <FieldIssue name="source" />
          </label>
          <label className="check switch">
            <input
              type="checkbox"
              aria-describedby="excerpt-help"
              checked={editing.enabled}
              onChange={(e) => set({ ...editing, enabled: e.target.checked })}
            />
            {t("enabled")}
          </label>
          <p id="excerpt-help" className="field-hint">
            {en ? "When enabled, this excerpt joins the random selection on the homepage." : "开启后，这条摘录会参与首页随机展示。"}
          </p>
        </AdminForm>
      )}
    </>
  );
}
