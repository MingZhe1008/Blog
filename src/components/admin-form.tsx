"use client";
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { isSessionExpired } from "@/lib/admin-session";
import { Dialog, Button, useEnglish } from "./admin-ui";
import { useUnsaved } from "./use-unsaved";
import { safeProjectUrl, splitTags } from "@/lib/admin-fields";
type TextField = { name: string; value: string; required?: boolean; maxLength?: number };
export const FormSubmitted = createContext(false);
function issue(input: TextField, en: boolean) {
  if (!input.name) return "";
  if (input.required && !input.value.trim()) return en ? "Required." : "请填写此项。";
  if (input.maxLength && input.maxLength > 0 && input.value.length > input.maxLength)
    return en ? `Use at most ${input.maxLength} characters.` : `不能超过 ${input.maxLength} 个字符。`;
  if (["url", "sourceUrl", "coverImage"].includes(input.name) && !safeProjectUrl(input.value))
    return en ? "Use an HTTP(S) URL or a site path." : "请输入 http(s) 地址或以 / 开头的站内路径。";
  if (input.name === "tags" && splitTags(input.value).some((v) => v.length > 100))
    return en ? "Maximum 100 characters per tag." : "单个标签不能超过 100 个字符。";
  return "";
}

export function FormField({ onValue, rows, ...field }: TextField & {
  id?: string;
  rows?: number;
  disabled?: boolean;
  placeholder?: string;
  onValue: (value: string) => void;
}) {
  const en = useEnglish();
  const submitted = useContext(FormSubmitted);
  const [touched, touch] = useState(false);
  const id = useId();
  const error = touched || submitted ? issue(field, en) : "";
  const props = {
    ...field,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onValue(e.target.value),
    onBlur: () => touch(true),
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? id : undefined,
  };
  return (
    <>
      {rows ? <textarea {...props} rows={rows} /> : <input {...props} />}
      {error && <span className="field-error" id={id} role="alert">{error}</span>}
    </>
  );
}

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
    feedback = useTranslations("notes"),
    [busy, set] = useState(false),
    [error, report] = useState(""),
    [dirty, mark] = useState(false);
  const [submitted, submit] = useState(false);
  const footer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // A new alert can push the actions past the bottom of a scrollable dialog.
    const actions = footer.current;
    const dialog = actions?.closest("dialog");
    if (error && actions && dialog && actions.getBoundingClientRect().bottom > dialog.getBoundingClientRect().bottom)
      dialog.scrollTop = dialog.scrollHeight;
  }, [error]);
  const locked = busy || uploading,
    edited = dirty || changed;

  const discard = useUnsaved(edited);
  async function cancel() {
    if (!locked && (!edited || await discard())) close();
  }
  return (
    <Dialog className="edit-form-dialog" title={title} busy={locked} close={cancel} large={large}>
      <form
        noValidate
        onChange={(e) => {
          mark(true);
          report("");
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (locked) return;
          submit(true);
          const first = Array.from(e.currentTarget.elements).find(
            (input) => (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) && issue(input, en),
          );
          if (first instanceof HTMLElement) {
            requestAnimationFrame(() => {
              first.focus({ preventScroll: true });
              first.scrollIntoView({ block: "center", inline: "nearest" });
            });
            return;
          }
          set(true);
          report("");
          try {
            const result = await onSave();
            if (result) report(result);
          } catch (error) {
            report(isSessionExpired(error) ? feedback("unauthorized")
              : en ? "Save not confirmed. Check the list before retrying." : "保存未确认，请先核对列表。");
          } finally {
            set(false);
          }
        }}
      >
        <div className="form-fields">
          <fieldset disabled={busy} className="form">
            <FormSubmitted.Provider value={submitted}>{children}</FormSubmitted.Provider>
          </fieldset>
        </div>
        <div className="form-footer" ref={footer}>
          {error && <p role="alert">{error}</p>}
          <div className="form-actions tools">
            <button type="button" className="pill" disabled={locked} onClick={cancel}>
              {en ? "Cancel" : "取消"}
            </button>
            <Button type="submit" isDisabled={locked} className="major">
              {busy ? (en ? "Saving…" : "保存中…") : save}
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
