"use client";

import { useCallback, useEffect } from "react";
import { useConfirm } from "./admin-confirmation";
import { useEnglish } from "./admin-ui";

type HistoryNavigation = EventTarget & {
  traverseTo: (key: string) => { finished: Promise<unknown> };
};
type HistoryEvent = Event & {
  navigationType?: string;
  destination?: { sameDocument?: boolean; key?: string };
};

export function useUnsaved(dirty: boolean) {
  const en = useEnglish();
  const ask = useConfirm();
  const discard = useCallback(() => ask({
    title: en ? "Discard changes?" : "放弃修改？",
    message: en ? "Your unsaved changes will be lost." : "离开后，未保存的修改将丢失。",
    cancel: en ? "Keep editing" : "继续编辑",
    action: en ? "Discard" : "放弃修改",
    danger: true,
  }), [ask, en]);

  useEffect(() => {
    if (!dirty) return;
    let active = true;
    let replay: HTMLAnchorElement | undefined;
    let traversal: string | undefined;
    // Refresh and closing the tab only allow a browser-managed warning.
    function unload(e: BeforeUnloadEvent) {
      if (replay) return;
      e.preventDefault();
      e.returnValue = true;
    }
    const navigation = (window as Window & { navigation?: HistoryNavigation }).navigation;
    async function traverse(event: HistoryEvent) {
      const destination = event.destination;
      const key = destination?.key;
      if (!event.cancelable || event.navigationType !== "traverse" || !destination?.sameDocument ||
          !key || !navigation?.traverseTo || traversal === key) return;
      event.preventDefault();
      if (!(await discard()) || !active) return;
      traversal = key;
      try {
        await navigation.traverseTo(key).finished;
      } catch {
        // A newer navigation can invalidate the entry. Keep the edited page in place.
      } finally {
        traversal = undefined;
      }
    }
    async function leave(e: MouseEvent) {
      const link = (e.target as Element)?.closest?.("a");
      if (!link || link === replay || !link.href || link.target === "_blank" || link.hasAttribute("download") ||
          e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const href = link.href;
      if (!(await discard()) || !active || !link.isConnected || link.href !== href) return;
      // Replay just this click, preserving Next Link routing and menu close handlers.
      replay = link;
      try {
        link.click();
      } finally {
        replay = undefined;
      }
    }
    navigation?.addEventListener("navigate", traverse);
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", leave, true);
    return () => {
      active = false;
      navigation?.removeEventListener("navigate", traverse);
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", leave, true);
    };
  }, [dirty, discard]);
  return discard;
}
