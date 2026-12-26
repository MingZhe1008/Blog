"use client";

import { useEffect, useRef, useState } from "react";
import { Expand, ImageOff, X } from "lucide-react";
import { useLocale } from "next-intl";
import { sitePath } from "@/lib/site-paths";

/** Shared, keyboard-accessible image viewer. The URL is never used as preview text. */
export function AdminImagePreview({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const thumbnail = useRef<HTMLImageElement>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const en = useLocale() === "en";
  const failed = failedSrc === src;
  const retry = en ? "Retry image" : "重新加载图片";
  const url = sitePath(src);
  const onError = () => setFailedSrc(src);
  useEffect(() => {
    // A thumbnail can finish loading before React has attached its error listener.
    const image = thumbnail.current;
    if (image?.complete && !image.naturalWidth) setFailedSrc(src);
  }, [src, failed]);
  function preview() {
    if (failed) {
      setFailedSrc(null);
      return;
    }
    setOpen(true);
    dialog.current?.showModal();
  }
  return <>
    <button type="button" className={`admin-image-preview ${className}`} onClick={preview}
      aria-label={failed ? retry : en ? `Preview ${alt}` : `预览${alt}`}>
      {failed ? (
        <span className="admin-image-error"><ImageOff size={20} />{en ? "Retry" : "点击重试"}</span>
      ) : <>
        <img ref={thumbnail} key={src} src={url} alt={alt} loading="lazy" onError={onError} />
        <span className="admin-image-expand"><Expand size={14} />{en ? "Preview" : "放大预览"}</span>
      </>}
    </button>
    <dialog ref={dialog} className="admin-image-dialog" aria-label={en ? "Image preview" : "图片预览"}
      onClose={() => setOpen(false)}
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
      <div className="admin-image-dialog-bar">
        <span>{alt}</span>
        <button type="button" autoFocus onClick={() => dialog.current?.close()}
          aria-label={en ? "Close preview" : "关闭预览"}><X size={22} /></button>
      </div>
      {open && (failed ? (
        <div className="admin-image-error">
          <span role="alert">{en ? "Image unavailable." : "图片加载失败。"}</span>
          <button className="pill" type="button" onClick={() => setFailedSrc(null)}>{retry}</button>
        </div>
      ) : <img src={url} alt={alt} onError={onError} />)}
    </dialog>
  </>;
}
