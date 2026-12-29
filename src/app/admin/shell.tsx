"use client";
import { Suspense, useContext, useEffect, useRef, useState, useTransition } from "react";
import Loading from "./loading";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  FileText,
  FolderKanban,
  NotebookPen,
  Quote,
  Images,
  Layers,
  Palette,
  ArrowUpRight,
  Languages,
  Monitor,
  Sun,
  Moon,
  Check,
  X,
  LogOut,
} from "lucide-react";
import { SidebarToggle, useSidebarState } from "@/components/sidebar-toggle";
import { IntentLink, useMenuPrefetch } from "@/components/intent-link";
import { useSetLocale } from "@/components/i18n-provider";
import { Surface, Dialog, ShellContext, useEnglish, IconButton } from "@/components/admin-ui";
import { ConfirmationProvider, useConfirm } from "@/components/admin-confirmation";
import { logoutAction } from "../admin-login/actions";
const paths = ["/admin", "/admin/projects", "/admin/notes", "/admin/excerpts", "/admin/images"];
function Total({ count }: { count: number }) {
  return useLinkStatus().pending ? <span className="admin-spinner" /> : <small>{count}</small>;
}
function Navigation({
  counts,
  warm,
  mobile,
  close,
  collapsed,
  toggle,
}: {
  counts: number[];
  warm: () => void;
  mobile: boolean;
  close: () => void;
  collapsed: boolean;
  toggle: () => void;
}) {
  const t = useTranslations("admin"),
    en = useEnglish(),
    locale = useSetLocale(),
    path = usePathname();
  const [show, set] = useState(false);
  const ask = useConfirm();
  const [signingOut, signOut] = useTransition();
  const { tone, setTone } = useContext(ShellContext);
  const labels = [t("articles"), en ? "Projects" : "项目管理", t("notes"), t("excerpts"), t("images")];
  const modes = { light: en ? "Light" : "浅色", dark: en ? "Dark" : "深色", system: en ? "System" : "跟随系统" };
  const appearance = en ? "Appearance" : "外观";
  function item(i: number) {
    const Icon = [FileText, FolderKanban, NotebookPen, Quote, Images][i];
    const href = paths[i];
    const active =
      path === href || path.startsWith((i ? href : "/admin/editor") + "/") || (!i && path === "/admin/editor");
    return (
      <Link
        key={href}
        href={href}
        prefetch={false}
        aria-current={active ? "page" : undefined}
        onNavigate={close}
        aria-label={labels[i]}
        title={labels[i]}
        className="navitem"
      >
        <Icon />
        <span>{labels[i]}</span>
        <Total count={counts[i]} />
      </Link>
    );
  }
  return (
    <aside className={"side" + (mobile ? " on" : "")} onPointerEnter={warm} onFocus={warm}>
      <div className="brand big">
        <Layers />
        <strong>{en ? "Admin" : "管理台"}</strong>
        {mobile ? (
          <IconButton label={en ? "Close" : "关闭主菜单"} onClick={close}>
            <X />
          </IconButton>
        ) : (
          <SidebarToggle
            controls="admin-main-menu"
            label={en ? "menu" : "主菜单"}
            collapsed={collapsed}
            onClick={toggle}
          />
        )}
      </div>
      <div>
        <p className="caption">{en ? "Content" : "内容管理"}</p>
        <nav id={mobile ? undefined : "admin-main-menu"}>{[0, 1, 2, 3].map(item)}</nav>
      </div>
      <div>
        <p className="caption">{en ? "Library" : "资源库"}</p>
        <nav>{item(4)}</nav>
      </div>
      <div className="side-bottom">
        <IntentLink className="navitem" href="/" aria-label={t("backToBlog")} title={t("backToBlog")}>
          <ArrowUpRight />
          <span>{t("backToBlog")}</span>
        </IntentLink>
        <button
          className="navitem"
          onClick={() => locale(en ? "zh" : "en")}
          aria-label={en ? "中文" : "English"}
          title={en ? "中文" : "English"}
        >
          <Languages />
          <span>{en ? "Language" : "语言"}</span>
          <small>{en ? "中文" : "English"}</small>
        </button>
        <button className="navitem" onClick={() => set(true)} aria-label={appearance} title={appearance}>
          <Palette />
          <span>{appearance}</span>
          <small>{modes[tone]}</small>
        </button>
        <div className="identity">
          <span className="avatar">M</span>
          <div>
            <b>MingZhe</b>
            <small>{en ? "Administrator" : "管理员"}</small>
          </div>
          <IconButton
            label={en ? "Sign out" : "退出登录"}
            disabled={signingOut}
            onClick={async () => {
              if (await ask({
                title: en ? "Sign out?" : "退出登录？",
                message: en ? "Any unsaved changes will be lost." : "退出后，未保存的修改将丢失。",
                action: en ? "Sign out" : "退出登录",
              })) signOut(logoutAction);
            }}
          >
            <LogOut />
          </IconButton>
        </div>
      </div>
      {show && (
        <Dialog title={appearance} close={() => set(false)}>
          <div className="stack">
            {(["light", "dark", "system"] as const).map((v, i) => {
              const Icon = [Sun, Moon, Monitor][i];
              return (
                <button
                  key={v}
                  aria-pressed={v === tone}
                  className={v === tone ? "major" : "pill"}
                  onClick={() => {
                    setTone(v);
                    set(false);
                  }}
                >
                  <Icon />
                  {modes[v]}
                  {tone === v && <Check />}
                </button>
              );
            })}
          </div>
        </Dialog>
      )}
    </aside>
  );
}
export function AdminShell({ children, counts }: { children: React.ReactNode; counts: number[] }) {
  const warm = useMenuPrefetch(paths, counts);
  const state = useSidebarState("admin-sidebar"),
    menu = useRef<HTMLDialogElement>(null);
  const [shown, set] = useState(false);
  useEffect(() => {
    if (shown) menu.current?.showModal();
  }, [shown]);
  const close = () => menu.current?.close();
  return (
    <Surface warmMenu={warm} open={() => { warm(); set(true); }}>
      <ConfirmationProvider>
        <div className={"mz-app" + (state.collapsed && !shown ? " closed" : "")}>
          <Navigation {...state} mobile={false} close={close} counts={counts} warm={warm} />
          {shown && (
            <dialog
              className="shell-drawer"
              ref={menu}
              onClose={() => set(false)}
              onClick={(e) => {
                if (e.target === menu.current) close();
              }}
            >
              <Navigation {...state} mobile close={close} counts={counts} warm={warm} />
            </dialog>
          )}
          <main className="workspace admin-content">
            <Suspense fallback={<Loading />}>{children}</Suspense>
          </main>
        </div>
      </ConfirmationProvider>
    </Surface>
  );
}
