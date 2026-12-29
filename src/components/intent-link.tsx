"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, type ComponentProps } from "react";
import { navigationCacheSeconds } from "@/lib/navigation-cache";

export function canPrefetch() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return navigator.onLine && !connection?.saveData && !document.hidden;
}

// The callback chooses its next deadline. Keep no timer in the background,
// offline or on a metered connection with data saving enabled.
export function schedulePrefetch(prepare: () => number, delay = 0) {
  let timer: number;
  let enabled = canPrefetch();
  function run() {
    enabled = canPrefetch();
    if (enabled) timer = window.setTimeout(run, prepare());
  }
  function onAvailability() {
    if (enabled === canPrefetch()) return;
    window.clearTimeout(timer);
    run();
  }
  const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
  if (enabled && delay) timer = window.setTimeout(run, delay);
  else run();
  window.addEventListener("online", onAvailability);
  window.addEventListener("offline", onAvailability);
  document.addEventListener("visibilitychange", onAvailability);
  connection?.addEventListener?.("change", onAvailability);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("online", onAvailability);
    window.removeEventListener("offline", onAvailability);
    document.removeEventListener("visibilitychange", onAvailability);
    connection?.removeEventListener?.("change", onAvailability);
  };
}

// Prepare one likely destination after a pause, without fetching a whole
// result set or following every keystroke.
export function useRoutePrefetch(href?: string) {
  const router = useRouter();
  useEffect(() => {
    if (!href) return;
    const timer = window.setTimeout(() => {
      if (canPrefetch()) router.prefetch(href);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [href, router]);
}

// A visible Link alone won't warm again after a long read, cache invalidation,
// or opening a narrow-screen drawer. The router deduplicates fresh entries.
const menuLifetime = navigationCacheSeconds * 1000 + 50;

export function useMenuPrefetch(paths: readonly string[], revision?: unknown) {
  const router = useRouter();
  const path = usePathname();
  const deadlines = useRef(new Map<string, { at: number; visited: boolean }>());
  const revisit = useRef(0);
  const prefetch = useCallback(() => {
    for (const href of paths) if (path !== href) router.prefetch(href);
  }, [path, paths, router]);
  useEffect(() => {
    revisit.current = 0;
    return schedulePrefetch(() => {
      prefetch();
      const now = Date.now();
      const next = now + menuLifetime;
      // A server action may have replaced the whole router cache. Also check
      // one lifetime after the latest navigation or explicit refresh.
      if (revisit.current <= now) revisit.current = next;
      let earliest = revisit.current;
      // A first visit resets only that entry. Do not postpone other routes.
      for (const href of paths) {
        const entry = deadlines.current.get(href);
        if (!entry || entry.at <= now || (href === path && !entry.visited)) {
          deadlines.current.set(href, { at: next, visited: href === path });
        } else if (href !== path) earliest = Math.min(earliest, entry.at);
      }
      return earliest - now;
    });
  }, [prefetch, revision, path, paths]);
  const warm = useCallback(() => {
    if (!canPrefetch()) return;
    prefetch();
    revisit.current = Date.now() + menuLifetime;
  }, [prefetch]);
  return warm;
}

export function LinkProgress() {
  const { pending } = useLinkStatus();
  const t = useTranslations("common");
  return pending ? <span className="route-pending sr-only" role="status">{t("loading")}</span> : null;
}

// Lists can contain many expensive readers or private editors. Only request
// the destination the user pauses on, focuses with the keyboard or touches.
export function useRouteIntent(href: string | undefined, prepare?: () => void) {
  const router = useRouter();
  const timer = useRef<number>(undefined);
  const cancel = () => window.clearTimeout(timer.current);
  useEffect(() => cancel, [href]);
  function warm() {
    cancel();
    if (!href || !canPrefetch()) return;
    if (prepare) prepare();
    else router.prefetch(href);
  }
  return {
    onMouseEnter: () => { cancel(); timer.current = window.setTimeout(warm, 70); },
    onMouseLeave: cancel,
    onFocus: warm,
    onTouchStart: warm,
  };
}

type Props = Omit<ComponentProps<typeof Link>, "href" | "prefetch" | keyof ReturnType<typeof useRouteIntent>> & {
  href: string;
  onIntent?: () => void;
};

export function IntentLink({ children, onIntent, ...props }: Props) {
  const intent = useRouteIntent(props.target === "_blank" ? undefined : props.href, onIntent);
  return (
    <Link {...props} prefetch={false} {...intent}>
      {children}
      {!onIntent && <LinkProgress />}
    </Link>
  );
}
