"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { WritingEditor } from "./writing-editor";
import { useEnglish } from "./admin-ui";
import { saveNote } from "@/server-actions/notes";
import type { Note } from "@/lib/notes";
import { FolderChoice } from "./folder-choice";

export function NoteEditor({
  note,
  paths,
  initialPath,
}: {
  note?: Note;
  paths: string[][];
  initialPath?: string[];
}) {
  const t = useTranslations("notes");

  const en = useEnglish(),
    start = note?.path.length ? note.path : (initialPath ?? [""]);
  const [levels, setLevels] = useState(start);
  return (
    <WritingEditor
      initial={note}
      note
      dirty={JSON.stringify(levels) !== JSON.stringify(start)}
      validate={() => {
        const index = levels.findIndex((v) => !v.trim());
        if (index !== -1)
          return {
            id: "level-" + index,
            error: en ? "Enter a folder name." : "请填写第 " + (index + 1) + " 级目录。",
          };
      }}
      fields={(title, disabled, problem) => (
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
                        aria-invalid={problem?.id === "level-" + index}
                        aria-describedby={problem?.id === "level-" + index ? "editor-problem" : undefined}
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
                      {problem?.id === "level-" + index && <small id="editor-problem" role="alert">{problem.error}</small>}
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
        const result = await saveNote({ ...draft, id: note?.id, path: levels });
        if (result.error) return t(result.error);
      }}
    />
  );
}
