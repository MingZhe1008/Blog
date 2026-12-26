"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { List, PanelLeftClose, PanelRightClose, X } from "lucide-react";
import { useLocale } from "next-intl";

export type Rail = "tree" | "outline";

export function useNoteLayout(index: boolean) {
  const [layout, setLayout] = useState("wide");
  const [drawer, setDrawer] = useState<Rail | null>(null);

  useLayoutEffect(() => {
    const small = matchMedia(index ? "(width < 960px)" : "(width <= 760px), (width < 960px) and (height <= 500px)");
    const compact = matchMedia("(width < 1080px)");
    function update() {
      setDrawer(null);
      setLayout(small.matches ? "mobile" : !index && compact.matches ? "compact" : "wide");
    }
    update();
    small.addEventListener("change", update);
    compact.addEventListener("change", update);
    return () => {
      small.removeEventListener("change", update);
      compact.removeEventListener("change", update);
    };
  }, [index]);

  return { layout, drawer, setDrawer };
}

// A single tree and a single outline. Native dialogs keep focus inside the
// active drawer and return it to the opener on close.
export function NoteRail({
  side, label, floating, visible, dismiss, children,
}: {
  side: Rail;
  label: string;
  floating: boolean;
  visible: boolean;
  dismiss: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const en = useLocale() === "en";
  const outline = side === "outline";
  const Close = floating ? X : outline ? PanelRightClose : PanelLeftClose;
  const closeLabel = (en ? (floating ? "Close " : "Hide ") : (floating ? "关闭" : "收起")) + label;
  const id = "nr-" + side + "-rail";
  const className = outline ? "nr-outline" : "nr-nav";

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || !visible) return;
    const opener = document.getElementById(`nr-${side}-trigger`);
    node.showModal();
    node.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true });
    return () => {
      node.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [floating, visible, side]);

  const content = (
    <>
      <div className="nr-label">
        <span>{outline && <List size={16} aria-hidden="true" />}{label}</span>
        <button
          type="button"
          className="sidebar-toggle"
          aria-label={closeLabel}
          title={closeLabel}
          onClick={dismiss}
        >
          <Close size={18} aria-hidden="true" />
        </button>
      </div>
      {children}
    </>
  );
  if (!floating) {
    return (
      <aside id={id} className={className} aria-label={label} hidden={!visible}>
        {content}
      </aside>
    );
  }
  return (
    <dialog
      ref={dialog}
      id={id}
      className={`nr-drawer ${className}`}
      aria-label={label}
      onCancel={event => {
        event.preventDefault();
        dismiss();
      }}
      onKeyDown={event => {
        // Let the existing global search take focus when opened via Ctrl+F.
        if (event.ctrlKey && event.key.toLowerCase() === "f") dismiss();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <div className="nr-drawer-content">{content}</div>
    </dialog>
  );
}
