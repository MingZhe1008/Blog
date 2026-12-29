"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, type ComponentProps } from "react";

export function canPrefetch() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return navigator.onLine && !connection?.saveData && !document.hidden;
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
export function useMenuPrefetch(paths: readonly string[], revision?: unknown) {
  const router = useRouter();
  const path = usePathname();
  const warm = useCallback(() => {
    if (!canPrefetch()) return;
    for (const href of paths) if (path !== href) router.prefetch(href);
  }, [path, paths, router]);
  useEffect(() => {
    warm();
    window.addEventListener("online", warm);
    document.addEventListener("visibilitychange", warm);
    return () => {
      window.removeEventListener("online", warm);
      document.removeEventListener("visibilitychange", warm);
    };
  }, [warm, revision]);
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
