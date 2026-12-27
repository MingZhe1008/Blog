"use client";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import Link from "next/link";
import {
  AlignJustify, ArrowUpRight, Check, ChevronRight, Copy, Eye, FileText, PanelRight,
  PanelRightOpen, PencilLine, Trash2,
} from "lucide-react";
import {
  Create, DateLabel, Dialog, Empty, Filters, Heading, IconButton, ShellContext,
  Sort, Status, useEnglish, useLibrary,
} from "@/components/admin-ui";
import { AdminImagePreview } from "@/components/admin-image-preview";
import { deleteArticle } from "@/server-actions/articles";
import { isSessionExpired } from "@/lib/admin-session";
import type { ArticleSummary } from "@/lib/data";
import { sitePath } from "@/lib/site-paths";

const viewKey = "admin-article-view";
const editorPath = (a: ArticleSummary) => `/admin/editor/${a.id}`;
const publicPath = (a: ArticleSummary) => "/articles/" + encodeURIComponent(a.slug);

function ViewArticle({ article, icon = false }: { article: ArticleSummary; icon?: boolean }) {
  const en = useEnglish(), t = useTranslations("admin");
  const memory = useContext(ShellContext).lists.articles;
  const live = article.status === "published";
  const label = live ? t("viewPost") : en ? "Preview draft" : "预览草稿";
  return (
    <Link
      href={live ? publicPath(article) : editorPath(article) + "?preview=1"}
      onNavigate={() => { if (!live) memory.selected = article.id; }}
      target={live ? "_blank" : undefined}
      className={icon ? "icon sm" : "pill"}
      title={label}
      aria-label={icon ? label + " " + article.title : undefined}
    >
      {live ? <ArrowUpRight /> : <Eye />}
      {!icon && label}
    </Link>
  );
}

function ArticleDetails({ article: a, remove }: { article: ArticleSummary; remove: () => void }) {
  const t = useTranslations("admin"), en = useEnglish();
  const [copied, report] = useState<"ok" | "error">();
  const path = sitePath(publicPath(a));
  const updated = new Date(a.updatedAt).toLocaleString("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  useEffect(() => {
    if (copied !== "ok") return;
    const id = setTimeout(() => report(undefined), 2000);
    return () => clearTimeout(id);
  }, [copied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(path);
      report("ok");
    } catch {
      report("error");
    }
  }
  return (
    <div className="post-detail">
      {a.coverImage && <AdminImagePreview src={a.coverImage} alt={a.title} />}
      <div className="spread">
        <Status live={a.status === "published"} />
        <span className="sub">{en ? "Updated" : "更新于"} <time dateTime={a.updatedAt}>{updated}</time></span>
      </div>
      <h2>{a.title}</h2>
      {!!a.tags?.length && (
        <div className="pieces">
          {a.tags.map((tag, index) => <span className="chip" key={index}>{tag}</span>)}
        </div>
      )}
      <section>
        <b>{t("label_excerpt")}</b>
        <p>{a.excerpt || (en ? "No summary" : "未填写摘要")}</p>
      </section>
      <section>
        <b>{en ? "Article path" : "文章路径"}</b>
        <div className="post-path">
          <span>{path}</span>
          <IconButton className="icon sm" label={en ? "Copy path" : "复制路径"} onClick={copy}>
            {copied === "ok" ? <Check /> : <Copy />}
          </IconButton>
        </div>
        {copied === "ok" && <span role="status" className="sr-only">{t("copied")}</span>}
        {copied === "error" && <span role="alert">{en ? "Select the path and copy it manually." : "复制失败，请选中路径手动复制。"}</span>}
      </section>
      <div className="post-actions bottom">
        <ViewArticle article={a} />
        <Link className="major" href={editorPath(a)}><PencilLine />{t("editPost")}</Link>
      </div>
      <button className="textlink red sm" onClick={remove}>
        <Trash2 />{en ? "Delete article" : "删除博客"}
      </button>
    </div>
  );
}

function Thumbnail({ src }: { src: string | null }) {
  const [failed, setFailed] = useState<string>();
  return src && failed !== src ? (
    <img
      className="post-thumb"
      src={sitePath(src)}
      alt=""
      loading="lazy"
      ref={(img) => { if (img?.complete && !img.naturalWidth) setFailed(src); }}
      onError={() => setFailed(src)}
    />
  ) : (
    <span className="post-thumb"><FileText /></span>
  );
}

export function AdminPageView({ articles }: { articles: ArticleSummary[] }) {
  const router = useRouter();
  const feedback = useTranslations("notes");
  const t = useTranslations("admin"), en = useEnglish();
  const memory = useContext(ShellContext).lists.articles;
  const lib = useLibrary(memory);
  const [selected, pick] = useState(memory.saved ?? memory.selected);
  const [compact, setCompact] = useState(false);
  const [drawer, open] = useState(false);
  const [pending, setPending] = useState(false);
  const [remove, ask] = useState<ArticleSummary>();
  const [message, report] = useState("");
  const list = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null);
  const criteria = useRef({ query: lib.query, filter: lib.filter, oldest: lib.oldest });
  const pool = articles.filter((a) => lib.matches(a.title, ...(a.tags ?? [])));
  const published = pool.filter((a) => a.status === "published").length;
  const rows = pool.filter((a) => !lib.filter || lib.filter === (a.status === "draft" ? 1 : 2));
  if (lib.oldest) rows.reverse();
  const active = rows.find((a) => a.id === selected) ?? rows[0];
  const title = en ? "Article details" : "文章详情";

  useLayoutEffect(() => {
    try { setCompact(localStorage.getItem(viewKey) === "list"); } catch {}
    if (list.current) list.current.scrollTop = memory.scrollTop ?? 0;
    if (memory.saved && !rows.some(a => a.id === memory.saved)) {
      report(en ? "The saved article is outside the current filters." : "已保存的博客不符合当前筛选条件。");
    }
    memory.saved = undefined;
  }, []);
  useLayoutEffect(() => {
    panel.current?.scrollTo(0, 0);
    const { query, filter, oldest } = criteria.current;
    if (query !== lib.query || filter !== lib.filter || oldest !== lib.oldest) {
      list.current?.scrollTo(0, 0);
      criteria.current = { query: lib.query, filter: lib.filter, oldest: lib.oldest };
    }
    if (active && selected === active.id) {
      list.current?.querySelector<HTMLElement>('[data-selected="true"]')?.scrollIntoView({ block: "nearest" });
    }
  }, [compact, active?.id, selected, lib.query, lib.filter, lib.oldest]);
  useEffect(() => {
    memory.selected = selected;
  }, [memory, selected]);
  function changeView(next: boolean) {
    setCompact(next);
    open(false);
    try {
      localStorage.setItem(viewKey, next ? "list" : "split");
    } catch {
      report(en ? "View changed for this visit. Check browser storage." : "已切换视图，浏览器未能记住偏好。");
    }
  }
  function inspect(a: ArticleSummary) {
    pick(a.id);
    if (!panel.current?.getClientRects().length) open(true);
  }

  async function confirmDelete() {
    if (!remove || pending) return;
    setPending(true);
    try {
      const result = await deleteArticle({ id: remove.id, updatedAt: remove.updatedAt });
      if ("refreshPending" in result && result.refreshPending) router.refresh();
      const error = "error" in result ? result.error : null;
      report(
        error === "conflict"
          ? en ? "Article changed or deleted. Refresh first." : "文章已变更或已删除，请刷新列表。"
          : error === "unauthorized"
            ? feedback("unauthorized")
            : error
              ? en ? "Check the list before retrying." : "删除未确认，请刷新列表核对。"
              : en ? "Article deleted." : "已删除博客。",
      );
    } catch (error) {
      report(isSessionExpired(error) ? feedback("unauthorized")
        : en ? "Check the list before retrying." : "删除未确认，请刷新列表核对。");
    } finally {
      ask(undefined);
      open(false);
      setPending(false);
    }
  }

  return (
    <div className={compact ? "post-browser compact" : "post-browser"}>
      <Heading
        title={t("articles")}
        count={rows.length}
        unit="article"
        placeholder={en ? "Search title or tags" : "搜索标题或标签"}
        lib={lib}
        inlineSearch
        action={<Create href="/admin/editor" label={t("newPost")} />}
      />
      <div className="ctl">
        <Filters lib={lib} counts={[pool.length, pool.length - published, published]} />
        <div className="h">
          <Sort lib={lib} />
          <div className="segments post-views" role="group" aria-label={en ? "Layout" : "列表布局"}>
            {[PanelRight, AlignJustify].map((Icon, i) => {
              const label = i ? (en ? "List" : "列表") : (en ? "Split" : "分栏");
              return (
                <button
                  key={label}
                  title={i ? (en ? "B · Full list" : "B · 宽列表") : en ? "A · Split view" : "A · 分栏核对"}
                  aria-label={`${i ? "B" : "A"} ${label}`}
                  aria-pressed={compact === !!i}
                  onClick={() => changeView(!!i)}
                >
                  <Icon />{i ? "B" : "A"}<span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {message && <p role="status" className="post-feedback">{message}
        <button className="textlink" onClick={() => report("")}>{en ? "Dismiss" : "关闭"}</button>
      </p>}
      {active ? (
        <div className="post-panes">
          <section className="glass post-catalog" aria-label={t("articles")}>
            <div className="post-grid post-columns">
              <span>{compact ? t("title_col") : en ? "Title & tags" : "标题与标签"}</span>
              {compact && <span className="post-tags">{t("tags")}</span>}
              <span>{t("status")}</span>
              <span>{en ? t("updated") : "最近更新"}</span>
              <span>{t("actions")}</span>
            </div>
            <div className="post-rows" ref={list} onScroll={(e) => { memory.scrollTop = e.currentTarget.scrollTop; }}>
              {rows.map((a) => (
                <article key={a.id} className="post-grid post-row" data-selected={a === active}>
                  <button
                    className="post-subject"
                    title={a.title}
                    aria-label={(en ? "View details " : "查看详情 ") + a.title}
                    aria-pressed={!compact ? a === active : undefined}
                    onClick={() => inspect(a)}
                  >
                    {!compact && <Thumbnail src={a.coverImage} />}
                    <span className="post-heading">
                      <b>{a.title}</b>
                      {!compact && !!a.tags?.length && <small>{a.tags.join("　/　")}</small>}
                    </span>
                    <ChevronRight className="post-disclose" />
                  </button>
                  {compact && <span className="post-tags">{a.tags?.join(" · ") || "—"}</span>}
                  <Status live={a.status === "published"} />
                  <DateLabel value={a.updatedAt} full={compact} />
                  <div className="post-tools">
                    {compact && <ViewArticle article={a} icon />}
                    <Link
                      href={editorPath(a)}
                      title={t("edit")}
                      aria-label={t("edit") + " " + a.title}
                      className="icon sm"
                      onNavigate={() => { memory.selected = a.id; }}
                    >
                      <PencilLine />
                    </Link>
                    {compact && <IconButton className="icon sm" label={title + " " + a.title} onClick={() => inspect(a)}>
                      <PanelRightOpen />
                    </IconButton>}
                  </div>
                </article>
              ))}
            </div>
          </section>
          {!compact && (
            <aside className="glass post-info" ref={panel}>
              <div className="spread">
                <h3>{title}</h3>
                <IconButton label={en ? "Hide details" : "收起详情"} onClick={() => changeView(true)}><PanelRightOpen /></IconButton>
              </div>
              <ArticleDetails key={active.id} article={active} remove={() => ask(active)} />
            </aside>
          )}
          {drawer && (
            <Dialog title={title} className="post-sheet" close={() => open(false)}>
              <ArticleDetails key={active.id} article={active} remove={() => ask(active)} />
            </Dialog>
          )}
        </div>
      ) : <Empty lib={lib} message={t("noArticles")} />}
      {remove && (
        <Dialog title={t("confirmDelete")} busy={pending} close={() => ask(undefined)}>
          <div className="form">
            <strong>{remove.title}</strong>
            <div className="tools">
              <button disabled={pending} className="pill" onClick={() => ask(undefined)}>
                {en ? "Cancel" : "取消"}
              </button>
              <button className="danger-full" disabled={pending} onClick={confirmDelete}>
                {pending ? "…" : t("delete")}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
