"use client";

import { AdminImagePreview } from "@/components/admin-image-preview";
import { ImageUploadButton } from "@/components/image-upload-button";
import { Dialog, Heading, Filters, Status, Empty, IconButton, useLibrary } from "@/components/admin-ui";
import { useEffect, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { cleanupUnusedImages, deleteUploadedImage, retainUploadedImage } from "@/server-actions/upload";
import type { UploadedImage } from "@/lib/image-library";
import { CopyIcon, Trash2Icon, RefreshCw, ShieldCheck, Clock3, Check, ChevronDown } from "lucide-react";

const batchLimit = 200;

function shortName(name: string) {
  return name.length > 20 ? name.slice(0, 6) + "…" + name.slice(-8) : name;
}

type Filter = "all" | UploadedImage["status"];
function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ImagesPageView({ images }: { images: UploadedImage[] }) {
  const t = useTranslations("admin");
  const en = useLocale() === "en";
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const lib = useLibrary(),
    keys: Filter[] = ["all", "used", "temporary", "unused"],
    filter = keys[lib.filter];
  const [uploading, toggle] = useState(false);
  const [batchMode, setBatchMode] = useState(false);
  const [rules, setRules] = useState(false);
  const [confirmDelete, ask] = useState<UploadedImage | "cleanup">();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [copiedName, setCopiedName] = useState<string | null>(null);
  const labels = {
    all: en ? "All images" : "全部图片",
    used: en ? "In use" : "已引用",
    temporary: en ? "Temporary" : "临时未引用",
    unused: en ? "Ready to clean" : "可清理",
  };
  const compactLabels = [en ? "All" : "全部", labels.used, en ? "Temp" : "临时", en ? "Expired" : labels.unused];
  const date = (value: string) =>
    new Date(value).toLocaleString(en ? "en-US" : "zh-CN", {
      timeZone: "Asia/Shanghai",
      dateStyle: "medium",
      timeStyle: "short",
    });
  const day = (value: string) => new Date(value).toLocaleDateString(en ? "en-US" : "zh-CN", {
    month: "short", day: "numeric", timeZone: "Asia/Shanghai",
  });
  const pool = images.filter((i) => lib.matches(i.name, ...i.references.map((r) => r.title)));
  const visible = pool.filter((i) => filter === "all" || i.status === filter);
  const eligible = visible.filter((i) => i.status === "unused");
  const selectedEligible = eligible.filter((i) => selected.includes(i.name));
  const locked = !!busy || refreshing || uploading;
  useEffect(() => {
    setSelected([]);
    ask(undefined);
  }, [lib.query, lib.filter]);
  useEffect(() => {
    if (!copiedName) return;
    const timer = window.setTimeout(() => setCopiedName(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedName]);
  function toggleBatch() {
    setSelected([]);
    setBatchMode(!batchMode);
    setError("");
    setMessage("");
  }
  async function handleDelete(image: UploadedImage) {
    if (locked || image.status === "used") return;
    ask(undefined);
    setBusy(image.name);
    setError("");
    setMessage("");
    try {
      const result = await deleteUploadedImage(image.name);
      if ("error" in result) setError(result.error);
      else {
        setSelected((current) => current.filter((name) => name !== image.name));
        setMessage(en ? "Image deleted." : "已删除图片。");
      }
    } catch {
      setError(en ? "Deletion not confirmed. Refresh to check the library." : "删除结果未确认，请刷新图片库核对。");
    } finally {
      setBusy(null);
    }
  }

  async function cleanup(candidates: UploadedImage[]) {
    if (locked || !candidates.length || candidates.length > batchLimit) return;
    const batch = candidates;
    ask(undefined);
    setBusy("cleanup");
    setError("");
    setMessage("");
    try {
      const result = await cleanupUnusedImages(batch.map((image) => image.name));
      if ("error" in result) setError(result.error);
      else {
        setSelected([]);
        setBatchMode(false);
        setMessage(
          en
            ? `Deleted ${result.deleted.length}; skipped ${result.skipped.length}.`
            : `已清理 ${result.deleted.length} 张，跳过 ${result.skipped.length} 张。`,
        );
      }
    } catch {
      setError(en ? "Cleanup not confirmed. Refresh the library first." : "清理结果未确认，请刷新图片库核对。");
    } finally {
      setBusy(null);
    }
  }

  async function handleCopy(image: UploadedImage) {
    if (locked) return;
    setCopiedName(null);
    setBusy(image.name);
    setError("");
    setMessage("");
    try {
      const result = await retainUploadedImage(image.name);
      if (result.error) {
        setError(result.error);
        return;
      }
      try {
        await navigator.clipboard.writeText(image.url);
      } catch {
        const input = document.createElement("textarea");
        input.value = image.url;
        input.style.cssText = "position:fixed;left:-9999px;top:0";
        document.body.appendChild(input);
        const previous = document.activeElement;
        try {
          input.select();
          if (!document.execCommand("copy")) throw new Error("Clipboard unavailable");
        } finally {
          input.remove();
          if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
        }
      }
      setCopiedName(image.name);
      setMessage(en ? "Link copied. Retention renewed." : "已复制链接，保留期已更新。");
    } catch {
      setError(en ? "Copy failed. Please check clipboard permissions." : "复制失败，请检查剪贴板权限。");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Heading
        title={t("images")}
        count={images.length}
        unit={(en ? "images" : "张") + " · " + formatSize(images.reduce((sum, i) => sum + i.size, 0))}
        lib={lib}
        placeholder={en ? "Search names and references" : "搜索文件名或引用标题"}
        action={
          <ImageUploadButton
            primary
            onError={message => { setMessage(""); setError(message); }}
            disabled={locked}
            onBusyChange={toggle}
            onUploaded={() => {
              lib.reset();
              setBatchMode(false);
              setSelected([]);
              setError("");
              setMessage(en ? "Image available in the library." : "图片已入库。");
            }}
          />
        }
      />
      <div className="media-controls">
        <div className="ctl">
          <Filters lib={lib} labels={compactLabels}
            counts={keys.map(k => k === "all" ? pool.length : pool.filter(i => i.status === k).length)} />
          <IconButton label={en ? "Refresh" : "刷新状态"} disabled={locked} className="textlink sm media-refresh"
            onClick={() => {
              setSelected([]);
              setError("");
              setMessage("");
              startRefresh(() => router.refresh());
            }}>
            <RefreshCw className={refreshing ? "animate-spin" : ""} />
            {en ? "Refresh" : "刷新"}
          </IconButton>
        </div>
        <button className="textlink rules-trigger" aria-expanded={rules} aria-controls="retention-rules"
          onClick={() => setRules(!rules)}>{en ? "Retention" : "保留规则"}<ChevronDown /></button>
        <p className="sub" id="retention-rules" data-open={rules}>
          {en ? "Referenced images are protected. Copying or uploading again renews the 7-day retention period for unused images."
              : "已引用图片受保护。未引用图片保留 7 天，复制链接或重新上传会续期。"}
        </p>
        <button className="pill sm batch-toggle" disabled={locked || (!batchMode && !eligible.length)}
          aria-pressed={batchMode} onClick={toggleBatch}>
          {batchMode ? en ? "Done" : "退出批量" : en ? "Batch cleanup" : "批量清理"}
        </button>
      </div>
      {batchMode && (
        <div className="spread batch">
          <label className="check">
            <input type="checkbox" disabled={locked || !eligible.length}
              checked={!!eligible.length && selectedEligible.length === Math.min(eligible.length, batchLimit)}
              onChange={event => setSelected(event.target.checked ? eligible.slice(0, batchLimit).map(i => i.name) : [])} />
            {eligible.length > batchLimit ? (en ? "First 200 eligible" : "选前 200 张可清理图片")
              : en ? "Select eligible" : "全选可清理图片"}
          </label>
          <span className="sub" role="status">{en ? `Selected ${selectedEligible.length} / ${batchLimit}` : `已选 ${selectedEligible.length} / ${batchLimit} 张`}</span>
          <button
            className="soft red sm"
            disabled={locked || !selectedEligible.length}
            onClick={() => ask("cleanup")}
          >
            <Trash2Icon />
            {busy === "cleanup"
              ? "…"
              : (en ? "Clean selected" : "清理所选") + " (" + selectedEligible.length + ")"}
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!visible.length ? (
        <Empty lib={lib} message={t("noImages")} />
      ) : (
        <div className="media">
          {visible.map((image) => (
            <article className="asset glass" key={image.name} data-image-name={image.name} data-selected={batchMode && selected.includes(image.name)}>
              <AdminImagePreview src={image.url} alt={image.name} />
              <div className="spread">
                <Status live={image.status === "used"}>{labels[image.status]}</Status>
                {batchMode && image.status === "unused" ? (
                  <input
                    type="checkbox"
                    aria-label={(en ? "Select " : "选择 ") + image.name}
                    checked={selected.includes(image.name)}
                    disabled={locked || (!selected.includes(image.name) && selectedEligible.length >= batchLimit)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked ? [...selected, image.name] : selected.filter((n) => n !== image.name),
                      )
                    }
                  />
                ) : image.status === "used" ? (
                  <ShieldCheck />
                ) : image.status === "temporary" && (
                  <Clock3 />
                )}
              </div>
              <b className="file-name" title={image.name}>{image.references[0]?.title || shortName(image.name)}</b>
              <span className="file-info" title={date(image.lastModified)}>
                {image.name.split(".").pop()?.toUpperCase()} · {formatSize(image.size)} · {day(image.lastModified)}
              </span>
              <div className="sub">
                {image.references.length ? (
                  <details className="admin-media-references">
                    <summary>
                      {en
                        ? `Used by ${image.references.length} ${image.references.length === 1 ? "item" : "items"}`
                        : `${image.references.length} 处引用 · 查看来源`}
                    </summary>
                    <span className="full-filename">{image.name}</span>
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
                  <details className="admin-media-expiry"><summary>
                    {image.status === "temporary"
                      ? en
                        ? `Kept until ${date(image.cleanupAfter!)}`
                        : `保留至 ${date(image.cleanupAfter!)}`
                      : en
                        ? "Retention expired · ready to clean"
                        : "保留期已过，可批量清理"}
                  </summary><span className="full-filename">{image.name}</span></details>
                )}
              </div>
              {!batchMode && <div className="spread bottom">
                <button className="soft sm" disabled={locked} onClick={() => void handleCopy(image)}>
                  {copiedName === image.name ? <Check /> : <CopyIcon />}
                  {copiedName === image.name ? t("copied") : t("copyUrl")}
                </button>
                <button
                  className="textlink sm red"
                  disabled={locked || image.status === "used"}
                  onClick={() => ask(image)}
                >
                  {image.status === "used" ? (
                    <>
                      <ShieldCheck />
                      {en ? "Protected" : "受保护"}
                    </>
                  ) : (
                    <>
                      <Trash2Icon />
                      {busy === image.name ? "…" : image.status === "temporary" ? (en ? "Delete manually" : "手动删除") : t("delete")}
                    </>
                  )}
                </button>
              </div>}
            </article>
          ))}
        </div>
      )}
      {confirmDelete && (
        <Dialog close={() => ask(undefined)} title={confirmDelete === "cleanup"
          ? en ? "Clean selected images?" : "确认批量清理？"
          : en ? "Delete image?" : "确认删除图片？"}>
          <div className="form">
            {confirmDelete === "cleanup" ? <p>
              {en
                ? `Permanently delete ${selectedEligible.length} expired, unreferenced images (${formatSize(selectedEligible.reduce((n, image) => n + image.size, 0))})? Usage will be checked again before deletion.`
                : `将永久清理 ${selectedEligible.length} 张已过保留期且未引用的图片（${formatSize(selectedEligible.reduce((n, image) => n + image.size, 0))}）。删除前会再次检查引用状态。`}
            </p> : <>
              <strong className="full-filename">{confirmDelete.name}</strong>
              <p>{confirmDelete.status === "temporary"
                ? en ? "This image may be in an unsaved editor. Delete it before the retention period ends?"
                     : "这张图片仍在临时保留期内，可能正用于未保存的编辑。确定手动删除吗？"
                : t("confirmDeleteImage")}</p>
            </>}
            <div className="tools form-actions">
              <button className="pill" onClick={() => ask(undefined)}>{en ? "Cancel" : "取消"}</button>
              <button className="danger-full" disabled={locked || (confirmDelete === "cleanup" && !selectedEligible.length)}
                onClick={() => confirmDelete === "cleanup" ? void cleanup(selectedEligible) : void handleDelete(confirmDelete)}>
                {confirmDelete === "cleanup" ? en ? "Clean selected" : "确认清理" : t("delete")}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
