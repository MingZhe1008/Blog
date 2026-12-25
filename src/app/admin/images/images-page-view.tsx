"use client";

import { AdminImagePreview } from "@/components/admin-image-preview";
import { ImageUploadButton } from "@/components/image-upload-button";
import { Heading, Filters, Status, Empty, IconButton, useLibrary } from "@/components/admin-ui";
import { useEffect, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { cleanupUnusedImages, deleteUploadedImage, retainUploadedImage } from "@/server-actions/upload";
import type { UploadedImage } from "@/lib/image-library";
import { CopyIcon, Trash2Icon, RefreshCw, ShieldCheck, Clock3, Check } from "lucide-react";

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
  const date = (value: string) =>
    new Date(value).toLocaleString(en ? "en-US" : "zh-CN", {
      timeZone: "Asia/Shanghai",
      dateStyle: "medium",
      timeStyle: "short",
    });
  const pool = images.filter((i) => lib.matches(i.name, ...i.references.map((r) => r.title)));
  const visible = pool.filter((i) => filter === "all" || i.status === filter);
  const eligible = visible.filter((i) => i.status === "unused");
  const selectedEligible = eligible.filter((i) => selected.includes(i.name));
  const locked = !!busy || refreshing || uploading;
  useEffect(() => setSelected([]), [lib.query, lib.filter]);
  async function handleDelete(image: UploadedImage) {
    if (busy || image.status === "used") return;
    const prompt =
      image.status === "temporary"
        ? en
          ? "This image may be in an unsaved editor. Delete it anyway?"
          : "这张图片仍在临时保留期内，可能正用于未保存的编辑。确定删除吗？"
        : t("confirmDeleteImage");
    if (!confirm(prompt)) return;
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
      setError(en ? "Delete failed. Please retry." : "删除失败，请重试。");
    } finally {
      setBusy(null);
    }
  }

  async function cleanup(candidates: UploadedImage[]) {
    if (busy || !candidates.length) return;
    const batch = candidates.slice(0, 200);
    if (
      !confirm(
        en
          ? `Permanently delete ${batch.length} expired, unreferenced images (${formatSize(batch.reduce((sum, image) => sum + image.size, 0))})? Usage will be checked again before deletion.`
          : `确定永久清理 ${batch.length} 张已过保留期且未引用的图片（${formatSize(batch.reduce((sum, image) => sum + image.size, 0))}）？删除前会再次检查使用状态。`,
      )
    )
      return;
    setBusy("cleanup");
    setError("");
    setMessage("");
    try {
      const result = await cleanupUnusedImages(batch.map((image) => image.name));
      if ("error" in result) setError(result.error);
      else {
        setSelected((current) => current.filter((name) => !result.deleted.includes(name)));
        setMessage(
          en
            ? `Deleted ${result.deleted.length}; skipped ${result.skipped.length}.`
            : `已清理 ${result.deleted.length} 张，跳过 ${result.skipped.length} 张。`,
        );
      }
    } catch {
      setError(en ? "Cleanup failed. Please retry." : "清理失败，请重试。");
    } finally {
      setBusy(null);
    }
  }

  async function handleCopy(image: UploadedImage) {
    if (busy) return;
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
        input.select();
        const copied = document.execCommand("copy");
        input.remove();
        if (!copied) throw new Error("Clipboard unavailable");
      }
      setCopiedName(image.name);
      setTimeout(() => setCopiedName(null), 1800);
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
            disabled={locked}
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
          onClick={() => {
            setSelected([]);
            setError("");
            setMessage("");
            startRefresh(() => router.refresh());
          }}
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
              disabled={locked}
              checked={eligible.length === selectedEligible.length}
              onChange={(e) => setSelected(e.target.checked ? eligible.map((i) => i.name) : [])}
            />
            {en ? "Select cleanable images" : "全选当前可清理图片"}
          </label>
          <span className="sub">{en ? "Up to 200 per batch" : "每批最多 200 张"}</span>
          <button
            className="soft red sm"
            disabled={locked || !selectedEligible.length}
            onClick={() => void cleanup(selectedEligible)}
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
            <article className="asset glass" key={image.name} data-image-name={image.name}>
              <AdminImagePreview src={image.url} alt={image.name} />
              <div className="spread">
                <Status live={image.status === "used"}>{labels[image.status]}</Status>
                {image.status === "unused" ? (
                  <input
                    type="checkbox"
                    aria-label={(en ? "Select " : "选择 ") + image.name}
                    checked={selected.includes(image.name)}
                    disabled={locked}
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
                      {en
                        ? `Used by ${image.references.length} items`
                        : `${image.references.length} 处引用 · 查看来源`}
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
                <button className="soft sm" disabled={locked} onClick={() => void handleCopy(image)}>
                  {copiedName === image.name ? <Check /> : <CopyIcon />}
                  {copiedName === image.name ? t("copied") : t("copyUrl")}
                </button>
                <button
                  className="textlink sm red"
                  disabled={locked || image.status === "used"}
                  onClick={() => void handleDelete(image)}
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
    </>
  );
}
