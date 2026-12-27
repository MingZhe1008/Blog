"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { WritingEditor } from "./writing-editor";
import { useEnglish } from "./admin-ui";
import { saveNote } from "@/server-actions/notes";
import type { Note } from "@/lib/notes";
import { FolderChoice } from "./folder-choice";

export function NoteEditor({
  note: loaded,
  paths,
  initialPath,
}: {
  note?: Note;
  paths: string[][];
  initialPath?: string[];
}) {
  const t = useTranslations("notes");
  const [note, setNote] = useState(loaded);

  const en = useEnglish(),
    start = note?.path.length ? note.path : (initialPath ?? [""]);
  const [levels, setLevels] = useState(start);
  return (
    <WritingEditor
      initial={note}
      note
      makeCopy={() => setNote(undefined)}
      dirty={JSON.stringify(levels) !== JSON.stringify(start)}
      validate={() => {
        const index = levels.findIndex((v) => !v.trim());
        if (index !== -1)
          return {
            id: "level-" + index,
            error: en ? "Enter a folder name." : "请填写第 " + (index + 1) + " 级目录。",
          };
      }}
      fields={(title, disabled) => (
        <fieldset disabled={disabled}>
          <section className="note-hierarchy" aria-label={t("hierarchy")}>
            <div className="note-level-heading">
              <label>{t("hierarchy")}</label>
              <button type="button" disabled={levels.length >= 12} onClick={() => setLevels([...levels, ""])}>
                + {t("addLevel")}
              </button>
            </div>
            <p className="note-path">{t("hierarchyHelp")}</p>
            <div className="note-levels">
              {levels.map((level, index) => {
                const suggestions = [
                  ...new Set(
                    paths
                      .filter((p) => levels.slice(0, index).every((v, i) => p[i] === v.trim()))
                      .map((p) => p[index])
                      .filter(Boolean),
                  ),
                ];
                return (
                  <div key={index}>
                    <label className="note-level-number" htmlFor={`level-${index}`}>
                      {index + 1}
                    </label>
                    <div className="note-level-picker">
                      <input
                        id={`level-${index}`}
                        maxLength={100}
                        placeholder={en ? "Folder name" : "输入目录名"}
                        value={level}
                        required
                        onChange={(e) => setLevels(levels.map((v, i) => (i === index ? e.target.value : v)))}
                      />
                      <FolderChoice
                        options={suggestions}
                        label={t("selectExistingLevel")}
                        emptyLabel={t("noExistingLevel")}
                        onSelect={(selected) => setLevels(levels.map((v, i) => (i === index ? selected : v)))}
                      />
                    </div>
                    {levels.length > 1 && (
                      <button
                        className="note-level-remove"
                        type="button"
                        aria-label={`${t("removeLevel")} ${index + 1}`}
                        onClick={() => setLevels(levels.slice(0, index).concat(levels.slice(index + 1)))}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="note-breadcrumb">{[...levels.map((l) => l || "…"), title || "…"].join(" / ")}</p>
          </section>
        </fieldset>
      )}
      save={async (draft) => {
        const result = await saveNote({ ...draft, id: note?.id, updatedAt: note?.updatedAt, path: levels });
        if (result.error === "syntax") return t("syntax", { line: result.line });
        if (result.error === "conflict") return { issue: "conflict" };
        if (result.error === "unauthorized") return { issue: "unauthorized" };
        if (result.error === "saveFailed") return { issue: "unconfirmed" };
        if (result.error) return t(result.error);
        const path = levels.map((v) => v.trim());
        const tags = [...new Set(draft.tags.map((v) => v.trim()).filter(Boolean))];
        setNote({
          ...draft,
          id: result.id,
          title: draft.title.trim(),
          path,
          tags,
          updatedAt: result.updatedAt,
          createdAt: note?.createdAt ?? result.updatedAt,
        });
        setLevels(path);
        return { id: result.id, updatedAt: result.updatedAt, tags, refreshPending: result.refreshPending };
      }}
    />
  );
}
