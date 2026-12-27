"use client";
import { useState, type ReactNode } from "react";
import { Dialog, Button, useEnglish, useUnsaved } from "./admin-ui";
import { safeProjectUrl, splitTags } from "@/lib/admin-fields";
export function AdminForm({
  title,
  children,
  save,
  onSave,
  close,
  uploading = false,
  changed = false,
  large = false,
}: {
  title: string;
  children: ReactNode;
  save: string;
  onSave: () => Promise<string | undefined>;
  close: () => void;
  uploading?: boolean;
  changed?: boolean;
  large?: boolean;
}) {
  const en = useEnglish(),
    [busy, set] = useState(false),
    [error, report] = useState(""),
    [dirty, mark] = useState(false);
  const [fieldErrors, issues] = useState<Record<string, string>>({});
  const locked = busy || uploading,
    edited = dirty || changed;

  useUnsaved(edited);
  function cancel() {
    if (!locked && (!edited || confirm(en ? "Discard changes?" : "放弃未保存的修改？"))) close();
  }
  function check(input: EventTarget) {
    if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) || !input.name) return "";
    if (input.required && !input.value.trim()) return en ? "Required." : "请填写此项。";
    if (["url", "sourceUrl", "coverImage"].includes(input.name) && !safeProjectUrl(input.value))
      return en ? "Use an HTTP(S) URL or a site path." : "请输入 http(s) 地址或以 / 开头的站内路径。";
    if (input.name === "tags" && splitTags(input.value).some((v) => v.length > 100))
      return en ? "Maximum 100 characters per tag." : "单个标签不能超过 100 个字符。";
    return "";
  }
  function validate(input: EventTarget) {
    if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
      const result = check(input);
      if (input.name) {
        input.setAttribute("aria-invalid", String(!!result));
        issues((old) => ({ ...old, [input.name]: result }));
      }
      return result;
    }
  }
  return (
    <Dialog title={title} busy={locked} close={cancel} large={large}>
      <form
        noValidate
        onChange={(e) => {
          mark(true);
          report("");
          const input = e.target;
          if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
            if (fieldErrors[input.name]) validate(input);
          }
        }}
        onBlur={(e) => {
          validate(e.target);
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (locked) return;
          for (const input of Array.from(e.currentTarget.elements)) {
            if (validate(input)) {
              (input as HTMLElement).focus();
              return;
            }
          }
          set(true);
          report("");
          try {
            const result = await onSave();
            if (result) report(result);
          } catch {
            report(en ? "Save not confirmed. Check the list before retrying." : "保存未确认，请先核对列表。");
          } finally {
            set(false);
          }
        }}
      >
        <fieldset disabled={busy} className="form">
          {children}
          {(error || Object.values(fieldErrors).some(Boolean)) && (
            <p role="alert">{error || Object.values(fieldErrors).find(Boolean)}</p>
          )}
          <div className="form-actions tools">
            <button type="button" className="pill" disabled={locked} onClick={cancel}>
              {en ? "Cancel" : "取消"}
            </button>
            <Button type="submit" isDisabled={locked} className="major">
              {busy ? (en ? "Saving…" : "保存中…") : save}
            </Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
