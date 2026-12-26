"use client";

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, Button, useEnglish, useUnsaved } from "./admin-ui";
import { safeProjectUrl, splitTags } from "@/lib/admin-fields";

const FieldIssues = createContext<Record<string, string>>({});

export function FieldIssue({ name }: { name: string }) {
  const message = useContext(FieldIssues)[name];
  return message ? <small id={"issue-" + name} className="field-issue" role="alert">{message}</small> : null;
}

type Problem = { field: string; error: string };

export function AdminForm({
  title, children, save, onSave, close, uploading = false, changed = false, large = false,
}: {
  title: string;
  children: ReactNode;
  save: string;
  onSave: () => Promise<string | Problem | undefined>;
  close: () => void;
  uploading?: boolean;
  changed?: boolean;
  large?: boolean;
}) {
  const en = useEnglish();
  const [busy, set] = useState(false);
  const [error, report] = useState("");
  const [dirty, mark] = useState(false);
  const [fieldErrors, issues] = useState<Record<string, string>>({});
  const locked = busy || uploading;
  const edited = dirty || changed;
  useUnsaved(edited);
  const rejected = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!locked && rejected.current) {
      rejected.current.focus();
      rejected.current = null;
    }
  }, [locked, fieldErrors]);

  function cancel() {
    if (!locked && (!edited || confirm(en ? "Discard changes?" : "放弃未保存的修改？"))) close();
  }
  function check(input: HTMLInputElement | HTMLTextAreaElement) {
    if (input.required && !input.value.trim()) return en ? "Required." : "请填写此项。";
    if (["url", "sourceUrl", "coverImage"].includes(input.name) && !safeProjectUrl(input.value))
      return en ? "Use an HTTP(S) URL or a site path." : "请输入 http(s) 地址或以 / 开头的站内路径。";
    if (input.name === "tags" && splitTags(input.value).some(v => v.length > 100))
      return en ? "Maximum 100 characters per tag." : "单个标签不能超过 100 个字符。";
    return "";
  }
  function validate(input: EventTarget, message?: string) {
    if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement)) return;
    const name = input.name;
    if (!name) return;
    const result = message ?? (input instanceof HTMLSelectElement ? "" : check(input));
    input.setAttribute("aria-invalid", String(!!result));
    if (result) input.setAttribute("aria-errormessage", "issue-" + name);
    else input.removeAttribute("aria-errormessage");
    issues(previous => ({ ...previous, [name]: result }));
    return result;
  }

  return (
    <Dialog title={title} busy={locked} close={cancel} large={large}>
      <form className="admin-entry" noValidate aria-busy={locked}
        onChange={event => {
          mark(true);
          report("");
          const input = event.target;
          if ((input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement)
            && fieldErrors[input.name]) validate(input);
        }}
        onBlur={event => { validate(event.target); }}
        onSubmit={async event => {
          event.preventDefault();
          if (locked) return;
          const form = event.currentTarget;
          for (const input of Array.from(form.elements)) {
            if (validate(input)) {
              (input as HTMLElement).focus();
              return;
            }
          }
          set(true);
          report("");
          try {
            const result = await onSave();
            if (typeof result === "string") report(result);
            else if (result) {
              const input = form.elements.namedItem(result.field);
              if (input instanceof HTMLElement) {
                validate(input, result.error);
                rejected.current = input;
              } else report(result.error);
            }
          } catch {
            report(en ? "Save not confirmed. Check the list before retrying." : "保存未确认，请先核对列表。");
          } finally {
            set(false);
          }
        }}>
        <div className="entry-fields">
          <fieldset disabled={busy} className="form">
            <FieldIssues.Provider value={fieldErrors}>{children}</FieldIssues.Provider>
          </fieldset>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="form-actions tools">
          <button type="button" className="pill" disabled={locked} onClick={cancel}>
            {en ? "Cancel" : "取消"}
          </button>
          <Button type="submit" isDisabled={locked} className="major">
            {busy ? (en ? "Saving…" : "保存中…") : save}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
