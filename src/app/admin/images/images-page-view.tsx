"use client";

import { AdminImagePreview } from "@/components/admin-image-preview";
import { ImageUploadButton } from "@/components/image-upload-button";
import { useImageError } from "@/components/i18n-provider";
import { Heading, Filters, Status, Empty, IconButton, useLibrary } from "@/components/admin-ui";
import { DeleteMessage, useConfirm } from "@/components/admin-confirmation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { isSessionExpired } from "@/lib/admin-session";
import Link from "next/link";
import { cleanupUnusedImages, deleteUploadedImage, listUploadedImages, retainUploadedImage, type ImageFailure } from "@/server-actions/upload";
import type { UploadedImage } from "@/lib/image-library";
import { CopyIcon, Trash2Icon, RefreshCw, ShieldCheck, Clock3, Check, X } from "lucide-react";

type Filter = "all" | UploadedImage["status"];
function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ImagesPageView({ images: library }: { images: UploadedImage[] }) {
  const t = useTranslations("admin");
  const imageError = useImageError();
  const ask = useConfirm();
  const en = useLocale() === "en";
  const [refreshing, setRefreshing] = useState(false);
  const lib = useLibrary(),
    keys: Filter[] = ["all", "used", "temporary", "unused"],
    filter = keys[lib.filter];
  const [uploading, toggle] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  // A server action can confirm deletion before the refreshed route reaches the client.
  const [images, setImages] = useState(library);
  useEffect(() => setImages(library), [library]);
  function hideDeleted(names: string[]) {
    const removed = new Set(names);
    setImages((current) => current.filter((image) => !removed.has(image.name)));
  }
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | ImageFailure>("");
  const [needsCheck, setNeedsCheck] = useState(false);
  const [message, setMessage] = useState("");
  const [copiedName, setCopiedName] = useState<string | null>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  const actionBar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (busy) return;
    const button = actionButton.current;
    actionButton.current = null;
    if (!error || !button?.isConnected || !actionBar.current) return;
    const bar = actionBar.current.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    if (rect.bottom > bar.top && rect.top < bar.bottom) button.scrollIntoView({ block: "center", inline: "nearest" });
  }, [busy, error]);
  const labels = {
    all: en ? "All images" : "全部图片",
    used: en ? "In use" : "已引用",
    temporary: en ? "Temporary" : "临时未引用",
    unused: en ? "Ready to clean" : "可清理",
  };
  const date = (value: string) =>
    new Date(value).toLocaleString(en ? "en-US" : "zh-CN", {
      timeZone: "Asia/Shanghai",
      dateStyle: "medium",
      timeStyle: "short",
    });
  const pool = images.filter((i) => lib.matches(i.name, ...i.references.map((r) => r.title)));
  const visible = pool.filter((i) => filter === "all" || i.status === filter);
  const eligible = visible.filter((i) => i.status === "unused");
  const selection = new Set(selected);
  const selectedEligible = eligible.filter((i) => selection.has(i.name));
  const batch = selectedEligible.slice(0, 200);
  const batchSize = formatSize(batch.reduce((sum, image) => sum + image.size, 0));
  const remaining = selectedEligible.length - batch.length;
  const locked = !!busy || refreshing || uploading;
  useEffect(() => setSelected([]), [lib.query, lib.filter]);
  async function refresh() {
    if (locked) return;
    setRefreshing(true);
    try {
      // Only unlock after an authoritative read, independent of the route transition.
      const latest = await listUploadedImages();
      if ("error" in latest) {
        setNeedsCheck(true);
        setMessage("");
        setError(latest);
        return;
      }
      setImages(latest);
      setSelected([]);
      setError("");
      setMessage("");
      setNeedsCheck(false);
    } catch (error) {
      setNeedsCheck(true);
      setMessage("");
      setError(isSessionExpired(error) ? { error: "unauthorized" }
        : en ? "Could not refresh the library. Try again." : "图片库刷新失败，请重试。");
    } finally {
      setRefreshing(false);
    }
  }
  function deletionError(error: unknown) {
    setNeedsCheck(true);
    if (isSessionExpired(error)) return setError({ error: "unauthorized" });
    setError(en ? "Deletion not confirmed. Refresh to check the library before continuing." : "删除结果未确认，请先刷新核对图片库。");
  }
  async function handleDelete(image: UploadedImage, button: HTMLButtonElement) {
    if (locked || needsCheck || image.status === "used") return;
    const warning =
      image.status === "temporary"
        ? en
          ? "This image may be in an unsaved editor. Deleting it cannot be undone."
          : "这张图片仍在临时保留期内，可能正用于未保存的编辑。删除后无法恢复。"
        : t("confirmDeleteImage");
    if (!(await ask({
      title: en ? "Delete image?" : "删除图片？",
      message: <DeleteMessage name={image.name} warning={warning} />,
      action: en ? "Delete" : "删除",
      danger: true,
    }))) return;
    actionButton.current = button;
    setBusy(image.name);
    setError("");
    setMessage("");
    try {
      const result = await deleteUploadedImage(image.name);
      if ("error" in result) {
        setNeedsCheck(true);
        setError(result);
      } else {
        hideDeleted([image.name]);
        setSelected((current) => current.filter((name) => name !== image.name));
        if (result.refreshPending) {
          setNeedsCheck(true);
          setMessage(en ? "Image deleted. Refresh to check the library." : "图片已删除，请刷新核对图片库。");
        } else setMessage(en ? "Image deleted." : "已删除图片。");
      }
    } catch (error) {
      deletionError(error);
    } finally {
      setBusy(null);
    }
  }

  async function cleanup() {
    if (locked || needsCheck || !batch.length) return;
    if (!(await ask({
      title: en ? "Clean up images?" : "清理图片？",
      message: en
        ? `Permanently delete ${t("imageCount", { count: batch.length })} (${batchSize})? Usage and retention will be checked again.` +
          (remaining ? ` ${remaining} left for later.` : "")
        : `本次将永久删除 ${batch.length} 张图片（${batchSize}），删除前会复查引用和保留期。` +
          (remaining ? `另有 ${remaining} 张不在本次清理范围内。` : ""),
      action: en ? "Clean up" : "确认清理",
      danger: true,
    }))) return;
    setBusy("cleanup");
    setError("");
    setMessage("");
    try {
      const result = await cleanupUnusedImages(batch.map((image) => image.name));
      if ("error" in result) {
        setNeedsCheck(true);
        setError(result);
      } else {
        hideDeleted(result.deleted);
        const processed = new Set([...result.deleted, ...result.skipped]);
        setSelected((current) => current.filter((name) => !processed.has(name)));
        const summary = en
          ? `Deleted ${result.deleted.length}, skipped ${result.skipped.length}`
          : `已清理 ${result.deleted.length} 张，跳过 ${result.skipped.length} 张`;
        if (result.failed.length) {
          setNeedsCheck(true);
          setError(en
            ? `${summary}, failed ${result.failed.length}. Refresh to check the library.`
            : `${summary}，失败 ${result.failed.length} 张。请刷新核对图片库。`);
        } else if (result.refreshPending) {
          setNeedsCheck(true);
          setMessage(summary + (en ? ". Refresh to check the library." : "。请刷新核对图片库。"));
        } else setMessage(summary + (en ? "." : "。"));
      }
    } catch (error) {
      deletionError(error);
    } finally {
      setBusy(null);
    }
  }

  async function handleCopy(image: UploadedImage, button: HTMLButtonElement) {
    if (locked || needsCheck) return;
    actionButton.current = button;
    setBusy(image.name);
    setError("");
    setMessage("");
    let retained = false;
    try {
      const result = await retainUploadedImage(image.name);
      if ("error" in result) {
        setError(result);
        return;
      }
      retained = true;
      try {
        await navigator.clipboard.writeText(image.url);
      } catch {
        const input = document.createElement("textarea");
        input.value = image.url;
        input.style.cssText = "position:fixed;left:-9999px;top:0";
        document.body.appendChild(input);
        try {
          input.select();
          if (!document.execCommand("copy")) throw new Error("Clipboard unavailable");
        } finally {
          input.remove();
        }
      }
      setSelected((current) => current.filter((name) => name !== image.name));
      setCopiedName(image.name);
      setTimeout(() => setCopiedName(null), 1800);
    } catch (error) {
      if (isSessionExpired(error)) setError({ error: "unauthorized" });
      else if (!retained) setError(en ? "Could not confirm image availability. Refresh the library." : "未能确认图片状态，请刷新图片库。");
      else setError(en ? "Copy failed. Please check clipboard permissions." : "复制失败，请检查剪贴板权限。");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Heading
        title={t("images")}
        count={images.length}
        unit="image"
        detail={formatSize(images.reduce((sum, i) => sum + i.size, 0))}
        lib={lib}
        placeholder={en ? "Search names and references" : "搜索文件名或引用标题"}
        action={
          <ImageUploadButton
            primary
            disabled={locked || needsCheck}
            onBusyChange={toggle}
            onUploaded={() => {
              lib.reset();
              setError("");
              setMessage(en ? "Image available in the library." : "图片已入库。");
            }}
          />
        }
      />
      <div className="ctl">
        <Filters
          lib={lib}
          labels={keys.map((k) => labels[k])}
          counts={keys.map((k) => (k === "all" ? pool.length : pool.filter((i) => i.status === k).length))}
        />
        <IconButton
          label={en ? "Refresh" : "刷新状态"}
          disabled={locked}
          className="textlink sm"
          onClick={refresh}
        >
          <RefreshCw className={refreshing ? "animate-spin" : ""} />
          {en ? "Refresh" : "刷新状态"}
        </IconButton>
      </div>
      <p className="sub">
        {en
          ? "Referenced images are protected. Unused uploads are kept for 7 days. Copying or uploading again renews retention."
          : "已引用图片受保护。未引用图片保留 7 天，复制链接或重新上传会续期。"}
      </p>
      {eligible.length > 0 && (
        <div className="spread batch">
          <label className="check">
            <input
              type="checkbox"
              disabled={locked || needsCheck}
              checked={eligible.length === selectedEligible.length}
              ref={(el) => { if (el) el.indeterminate = !!batch.length && selectedEligible.length !== eligible.length; }}
              onChange={(e) => setSelected(e.target.checked ? eligible.map((i) => i.name) : [])}
            />
            {en ? "Select cleanable images" : "全选当前可清理图片"}
          </label>
          <span className="sub">{en ? "Up to 200 per batch" : "每批最多 200 张"}</span>
        </div>
      )}
      {!visible.length ? (
        <Empty lib={lib} message={t("noImages")} />
      ) : (
        <div className="media">
          {visible.map((image) => (
            <article className="asset glass" key={image.name} data-image-name={image.name}>
              <AdminImagePreview src={image.url} alt={image.name} />
              <div className="spread">
                <Status live={image.status === "used"}>{labels[image.status]}</Status>
                {image.status === "unused" ? (
                  <input
                    type="checkbox"
                    aria-label={(en ? "Select " : "选择 ") + image.name}
                    checked={selection.has(image.name)}
                    disabled={locked || needsCheck}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked ? [...selected, image.name] : selected.filter((n) => n !== image.name),
                      )
                    }
                  />
                ) : image.status === "used" ? (
                  <ShieldCheck />
                ) : (
                  <Clock3 />
                )}
              </div>
              <b title={image.name}>{image.name}</b>
              <span className="sub">
                {formatSize(image.size)} · {date(image.lastModified)}
              </span>
              <div className="sub">
                {image.references.length ? (
                  <details className="admin-media-references">
                    <summary>
                      {t("imageReferences", { count: image.references.length })}
                    </summary>
                    <ul>
                      {image.references.map((reference) => (
                        <li key={reference.kind + reference.href}>
                          <span>
                            {reference.kind === "article"
                              ? en
                                ? "Article"
                                : "文章"
                              : reference.kind === "note"
                                ? en
                                  ? "Note"
                                  : "笔记"
                                : en
                                  ? "Project"
                                  : "项目"}{" "}
                            · {reference.status === "published" ? t("published") : t("draft")}
                          </span>
                          <Link href={reference.href}>{reference.title}</Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <p className="admin-media-expiry">
                    {image.status === "temporary"
                      ? en
                        ? `Kept until ${date(image.cleanupAfter!)}`
                        : `保留至 ${date(image.cleanupAfter!)}`
                      : en
                        ? "Retention expired · ready to clean"
                        : "保留期已过，可安全清理"}
                  </p>
                )}
              </div>
              <div className="spread bottom">
                <button className="soft sm" disabled={locked || needsCheck} onClick={(e) => void handleCopy(image, e.currentTarget)}>
                  {copiedName === image.name ? <Check /> : <CopyIcon />}
                  {copiedName === image.name ? t("copied") : t("copyUrl")}
                </button>
                <button
                  className="textlink sm red"
                  disabled={locked || needsCheck || image.status === "used"}
                  onClick={(e) => void handleDelete(image, e.currentTarget)}
                >
                  {image.status === "used" ? (
                    <>
                      <ShieldCheck />
                      {en ? "Protected" : "受保护"}
                    </>
                  ) : (
                    <>
                      <Trash2Icon />
                      {busy === image.name ? "…" : t("delete")}
                    </>
                  )}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {(!!batch.length || error || message) && (
        <footer ref={actionBar} className="cleanup-bar" aria-label={en ? "Library actions" : "图片操作"}>
          <div className="cleanup-info">
            {!!batch.length && (
              <p role="status">
                <strong>{en ? `${selectedEligible.length} selected` : `已选 ${selectedEligible.length} 张`}</strong>
                <span>{en ? `This batch ${batch.length} (${batchSize}) · ${remaining} remaining`
                  : `本批 ${batch.length} 张（${batchSize}）· 剩余 ${remaining} 张`}</span>
              </p>
            )}
            {error && <p role="alert">{imageError(error)}</p>}
            {message && <p role="status">{message}</p>}
          </div>
          <div className="tools">
            {needsCheck ? (
              <button className="pill" disabled={locked} onClick={refresh}>
                <RefreshCw />{en ? "Refresh and check" : "刷新核对"}
              </button>
            ) : batch.length ? (
              <>
                <button className="textlink" disabled={locked} onClick={() => { setSelected([]); setMessage(""); setError(""); }}>
                  {en ? "Deselect" : "取消选择"}
                </button>
                <button className="soft red" disabled={locked} onClick={() => void cleanup()}>
                  <Trash2Icon />
                  {busy === "cleanup" ? (en ? "Cleaning…" : "清理中…")
                    : en ? `Clean ${batch.length}` : `清理本批 ${batch.length} 张`}
                </button>
              </>
            ) : (
              <IconButton label={en ? "Dismiss" : "关闭提示"} onClick={() => { setMessage(""); setError(""); }}><X /></IconButton>
            )}
          </div>
        </footer>
      )}
    </>
  );
}
