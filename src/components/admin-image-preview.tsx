"use client";

import { useRef, useState } from "react";
import { Expand, ImageOff, RefreshCw, X } from "lucide-react";
import { useLocale } from "next-intl";
import { sitePath } from "@/lib/site-paths";

/** The thumbnail is lazy. Mount the full image only while its dialog is open. */
export function AdminImagePreview({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failedSrc, setFailedSrc] = useState<string>();
  const [open, setOpen] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const en = useLocale() === "en";
  const failed = failedSrc === src;
  const retry = en ? "Image unavailable · retry" : "图片加载失败 · 点击重试";
  return (
    <>
      <button
        type="button"
        className={`admin-image-preview ${className}`}
        onClick={() => {
          if (failed) {
            // Remount the image instead of opening a dialog with a broken source.
            setFailedSrc(undefined);
            return;
          }
          setPreviewError(false);
          setOpen(true);
          dialog.current?.showModal();
        }}
        aria-label={failed ? `${retry} ${alt}` : en ? `Preview ${alt}` : `预览${alt}`}
      >
        {failed ? (
          <span className="admin-image-error"><ImageOff size={24} />{retry}</span>
        ) : (
          <>
            <img
              key={src}
              src={sitePath(src)}
              alt={alt}
              loading="lazy"
              ref={(img) => {
                // A server-rendered image may have failed before React attached onError.
                if (img?.complete && !img.naturalWidth) setFailedSrc(src);
              }}
              onError={() => setFailedSrc(src)}
            />
            <span className="admin-image-expand"><Expand size={14} /><span>{en ? "Preview" : "放大预览"}</span></span>
          </>
        )}
      </button>
      <dialog
        ref={dialog}
        className="admin-image-dialog"
        aria-label={en ? "Image preview" : "图片预览"}
        onClose={() => setOpen(false)}
        onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}
      >
        <div className="admin-image-dialog-bar">
          <span>{alt}</span>
          <button type="button" autoFocus onClick={() => dialog.current?.close()} aria-label={en ? "Close preview" : "关闭预览"}>
            <X size={22} />
          </button>
        </div>
        {open && (previewError ? (
          <button className="pill" type="button" onClick={() => setPreviewError(false)}>
            <RefreshCw />{retry}
          </button>
        ) : (
          <img src={sitePath(src)} alt={alt} onError={() => setPreviewError(true)} />
        ))}
      </dialog>
    </>
  );
}
