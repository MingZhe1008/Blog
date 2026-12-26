"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import {
  CalendarDays,
  ChevronsUp,
  ChevronDown,
  ArrowUpRight,
  Tags as TagIcon,
  Link as PathIcon,
  CircleDashed,
  FileText,
  PencilLine,
  Eye,
  Trash2,
} from "lucide-react";
import {
  Create,
  Heading,
  DateLabel,
  IconButton,
  Filters,
  Sort,
  Status,
  Tags,
  Dialog,
  Empty,
  useLibrary,
  useEnglish,
} from "@/components/admin-ui";
import { AdminImagePreview } from "@/components/admin-image-preview";
import { deleteArticle } from "@/server-actions/articles";
import type { ArticleSummary } from "@/lib/data";
import { sitePath } from "@/lib/site-paths";

export function AdminPageView({ articles }: { articles: ArticleSummary[] }) {
  const t = useTranslations("admin"),
    en = useEnglish(),
    lib = useLibrary();
  const [selected, pick] = useState<number | undefined>(articles[0]?.id),
    [expanded, expand] = useState<number>(),
    [pending, setPending] = useState(false),
    [remove, ask] = useState<ArticleSummary>(),
    [message, report] = useState("");
  const pool = articles.filter((a) => lib.matches(a.title, ...(a.tags ?? [])));
  const published = pool.filter((a) => a.status === "published").length;
  const rows = pool.filter((a) => !lib.filter || lib.filter === (a.status === "draft" ? 1 : 2));
  if (lib.oldest) rows.reverse();
  const active = rows.find((a) => a.id === selected) ?? rows[0];
  async function confirmDelete() {
    if (!remove || pending) return;
    setPending(true);
    try {
      const result = await deleteArticle({ id: remove.id, updatedAt: remove.updatedAt });
      const error = "error" in result ? result.error : null;
      report(
        error === "conflict"
          ? en
            ? "Content changed. Refresh first."
            : "文章已变更或已删除，请刷新列表。"
          : error
            ? en
              ? "Check the list before retrying."
              : "删除未确认，请刷新列表核对。"
            : en
              ? "Deleted."
              : "已删除博客。",
      );
    } catch {
      report(en ? "Check the list before retrying." : "删除未确认，请刷新列表核对。");
    } finally {
      ask(undefined);
      setPending(false);
    }
  }
  function detail(a: ArticleSummary, mobile = false) {
    const live = a.status === "published",
      url = "/articles/" + encodeURIComponent(a.slug);
    return (
      <aside className={"details " + (mobile ? "row-detail" : "glass")}>
        <div className="spread">
          <b>{en ? "Article details" : "文章详情"}</b>
          {mobile ? (
            <button className="soft" onClick={() => {
              expand(undefined);
              document.getElementById("article-row-" + a.id)?.focus({ preventScroll: true });
            }}>
              <ChevronsUp />
              {en ? "Collapse" : "收起"}
            </button>
          ) : (
            <Link href={`/admin/editor/${a.id}`} className="soft sm">
              <PencilLine />
              {t("edit")}
            </Link>
          )}
        </div>
        {a.coverImage && <AdminImagePreview src={a.coverImage} alt={a.title} />}
        <h2>{a.title}</h2>
        <dl className="meta">
          <div>
            <dt>
              <CircleDashed />
              {t("status")}
            </dt>
            <dd>
              <Status live={live} />
            </dd>
          </div>
          <div>
            <dt>
              <CalendarDays />
              {t("updated")}
            </dt>
            <dd>
              <DateLabel value={a.updatedAt} full />
            </dd>
          </div>
          <div>
            <dt>
              <TagIcon />
              {t("tags")}
            </dt>
            <dd className="pieces">
              {a.tags?.length
                ? a.tags.map((v, i) => (
                    <span className="chip" key={i}>
                      {v}
                    </span>
                  ))
                : "—"}
            </dd>
          </div>
          <div>
            <dt>
              <PathIcon />
              {en ? "Path" : "路径"}
            </dt>
            <dd className="url">{sitePath(url)}</dd>
          </div>
        </dl>
        <div>
          <b>{t("label_excerpt")}</b>
          <p className="summary">{a.excerpt || (en ? "No summary" : "未填写摘要")}</p>
        </div>
        <div className="spread bottom">
          <button className="textlink red sm" onClick={() => ask(a)}>
            <Trash2 />
            {en ? "Delete" : "删除博客"}
          </button>
          {live ? (
            <Link className="pill sm" href={url} target="_blank">
              <ArrowUpRight />
              {t("viewPost")}
            </Link>
          ) : (
            <Link className="pill sm" href={`/admin/editor/${a.id}?preview=1`}>
              <Eye />
              {en ? "Preview draft" : "预览草稿"}
            </Link>
          )}
        </div>
      </aside>
    );
  }
  return (
    <>
      <Heading
        title={t("articles")}
        count={articles.length}
        unit={en ? "articles" : "篇"}
        placeholder={en ? "Search title or tags" : "搜索标题或标签"}
        lib={lib}
        action={<Create href="/admin/editor" label={t("newPost")} />}
      />
      <div className="ctl">
        <Filters lib={lib} counts={[pool.length, pool.length - published, published]} />
        <Sort lib={lib} />
      </div>
      {message && <p role="status">{message}</p>}
      {active ? (
        <div className="pair">
          <section className="glass list-paper">
            <div className="list-title">
              <span>{en ? "Title & tags" : "标题与标签"}</span>
              <span>{t("status")}</span>
              <span>{t("updated")}</span>
            </div>
            {rows.map((a) => (
              <article key={a.id}>
                <div
                  className={`list-line ${a === active ? "picked" : ""} ${expanded === a.id ? "expanded" : ""}`}
                >
                  <button
                    className="open-row"
                    id={"article-row-" + a.id}
                    aria-pressed={a === active}
                    onClick={() => {
                      pick(a.id);
                      expand(expanded === a.id ? undefined : a.id);
                    }}
                  >
                    <FileText />
                    <span>
                      <span className="item-title">{a.title}</span>
                      <Tags tags={a.tags ?? []} />
                    </span>
                    <span className="disclosure sm">
                      <ChevronDown />
                    </span>
                  </button>
                  <Status live={a.status === "published"} />
                  <DateLabel value={a.updatedAt} />
                  <Link
                    href={`/admin/editor/${a.id}`}
                    title={t("edit")}
                    aria-label={t("edit") + " " + a.title}
                    className="icon sm"
                  >
                    <PencilLine />
                  </Link>
                </div>
                {expanded === a.id && detail(a, true)}
              </article>
            ))}
          </section>
          {detail(active)}
        </div>
      ) : (
        <Empty lib={lib} message={t("noArticles")} />
      )}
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
    </>
  );
}
