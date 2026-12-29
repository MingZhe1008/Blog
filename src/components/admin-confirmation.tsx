"use client";

import { createContext, useCallback, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, useEnglish } from "./admin-ui";

type Options = {
  title: string;
  message: ReactNode;
  action: string;
  cancel?: string;
  danger?: boolean;
};

export function DeleteMessage({ name, warning }: { name: string; warning?: string }) {
  const en = useEnglish();
  return (
    <>
      <strong>{name}</strong>
      <p>{warning ?? (en ? "This cannot be undone." : "此操作不可撤销。")}</p>
    </>
  );
}

export function ConfirmDialog({
  title, message, action, cancel, danger, busy = false, close, accept,
}: Options & { busy?: boolean; close: () => void; accept: () => void }) {
  const en = useEnglish();
  const description = useId();
  return (
    <Dialog title={title} description={description} close={close} busy={busy} className="action-dialog">
      <div className="form">
        <div id={description}>{message}</div>
        <div className="tools form-actions">
          <button type="button" className="pill" data-initial-focus disabled={busy} onClick={close}>
            {cancel ?? (en ? "Cancel" : "取消")}
          </button>
          <button type="button" className={danger ? "danger-full" : "major"} disabled={busy} onClick={accept}>
            {busy ? (en ? "Processing…" : "处理中…") : action}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

// Render above the calling form or mobile drawer. Only its owner may withdraw a pending request.
type Request = (owner: string, options: Options | null) => Promise<boolean>;
const ConfirmationContext = createContext<Request | null>(null);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [options, show] = useState<Options | null>(null);
  const pending = useRef<{ owner: string; resolve: (accepted: boolean) => void } | null>(null);
  const finish = useCallback((accepted: boolean) => {
    const current = pending.current;
    if (!current) return;
    pending.current = null;
    show(null);
    current.resolve(accepted);
  }, []);
  const request = useCallback<Request>((owner, options) => {
    if (!options && pending.current?.owner === owner) finish(false);
    if (!options || pending.current) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      pending.current = { owner, resolve };
      show(options);
    });
  }, [finish]);

  return (
    <ConfirmationContext.Provider value={request}>
      {children}
      {options && <ConfirmDialog {...options} close={() => finish(false)} accept={() => finish(true)} />}
    </ConfirmationContext.Provider>
  );
}

export function useConfirm() {
  const request = useContext(ConfirmationContext);
  const owner = useId();
  if (!request) throw new Error("Missing ConfirmationProvider");
  useLayoutEffect(() => () => { void request(owner, null); }, [owner, request]);
  return useCallback((options: Options) => request(owner, options), [owner, request]);
}
