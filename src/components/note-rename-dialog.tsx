"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Dialog, useEnglish } from "./admin-ui";

export function NoteRenameDialog({
  folder, original, busy, error, blocked, close, rename, clearError,
}: {
  folder: boolean;
  original: string;
  busy: boolean;
  error: string;
  blocked: boolean;
  close: () => void;
  rename: (name: string) => void;
  clearError: () => void;
}) {
  const en = useEnglish();
  const input = useRef<HTMLInputElement>(null);
  const hint = useId();
  const [value, change] = useState(original);
  const [touched, touch] = useState(false);
  useEffect(() => {
    if (error && !busy) input.current?.focus();
  }, [error, busy]);
  const name = value.trim();
  const limit = folder ? 100 : 200;
  const validation = !name
    ? (en ? "Enter a name." : "请输入新名称。")
    : name.length > limit
      ? (en ? `Use at most ${limit} characters.` : `名称不能超过 ${limit} 个字符。`)
      : "";
  const problem = error || (touched ? validation : "");
  return (
    <Dialog
      title={folder ? (en ? "Rename folder" : "重命名文件夹") : (en ? "Rename note" : "重命名笔记")}
      className="action-dialog"
      busy={busy}
      close={close}
    >
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || blocked || name === original) return;
          touch(true);
          if (validation || error) {
            input.current?.focus();
            return;
          }
          rename(name);
        }}
      >
        <label className="field">
          {en ? "New name" : "新名称"}
          <input
            ref={input}
            data-initial-focus
            autoComplete="off"
            value={value}
            required
            readOnly={busy || blocked}
            aria-invalid={problem && !blocked ? true : undefined}
            aria-describedby={problem ? hint : undefined}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={() => touch(true)}
            onChange={(e) => {
              change(e.target.value);
              if (error) clearError();
            }}
          />
          {problem && <span className="field-error" id={hint} role="alert">{problem}</span>}
        </label>
        <div className="tools form-actions">
          <button type="button" className="pill" disabled={busy} onClick={close}>
            {en ? "Cancel" : "取消"}
          </button>
          <button type="submit" className="major" disabled={busy || !!problem || name === original}>
            {busy ? (en ? "Saving…" : "保存中…") : en ? "Rename" : "确认重命名"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
