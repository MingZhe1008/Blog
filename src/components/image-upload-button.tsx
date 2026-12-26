"use client";
import { useState, useRef, type ReactNode } from "react";
import { ImagePlus, Upload } from "lucide-react";
import { uploadImageFile } from "@/server-actions/upload";
import { AdminImagePreview } from "./admin-image-preview";
import { Button, useEnglish } from "./admin-ui";

type UploadProps = {
  onError?: (message: string) => void;
  onUploaded: (url: string) => void;
  onBusyChange: (v: boolean) => void;
  disabled?: boolean;
  primary?: boolean;
  inline?: boolean;
  children?: ReactNode;
};
export function ImageUploadButton({ onUploaded, onError, onBusyChange, disabled, primary, inline, children }: UploadProps) {
  const en = useEnglish(),
    input = useRef<HTMLInputElement>(null),
    [busy, set] = useState(false),
    [over, drag] = useState(false),
    [error, setError] = useState("");
  const fail = onError ?? setError;
  async function upload(file?: File) {
    if (disabled || busy || !file) return;
    if (file.size > 10 * 1024 * 1024) {
      fail(en ? "Maximum size is 10 MB." : "图片不能超过 10 MB。");
      return;
    }
    set(true);
    onBusyChange(true);
    fail("");
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await uploadImageFile(form);
      if ("error" in res) {
        const [zh, english] = res.error.split(" / ");
        fail(en && english ? english : zh);
      }
      else onUploaded(res.url);
    } catch {
      fail(en ? "Check the image library before retrying." : "上传未确认，请先核对图片库。");
    } finally {
      set(false);
      onBusyChange(false);
    }
  }
  return (
    <div
      title={inline ? (en ? "Insert image" : "插入图片") : undefined}
      className={"upload-control" + (over ? " is-drop-target" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        drag(true);
      }}
      onDragLeave={() => drag(false)}
      onDrop={(e) => {
        e.preventDefault();
        drag(false);
        void upload(e.dataTransfer.files[0]);
      }}
      onPaste={(e) => {
        const f = e.clipboardData.files[0];
        if (f) {
          e.preventDefault();
          void upload(f);
        }
      }}
    >
      {children}
      <Button
        type="button"
        aria-label={inline ? (en ? "Insert image" : "插入图片") : undefined}
        className={primary ? "major" : "soft sm"}
        isDisabled={disabled || busy}
        onPress={() => input.current?.click()}
      >
        {primary ? <Upload /> : <ImagePlus />}
        <span>{busy
          ? en
            ? "Uploading…"
            : "上传中…"
          : over
            ? en
              ? "Drop here"
              : "释放上传"
            : inline ? (en ? "Image" : "插图") : (en ? "Upload image" : "上传图片")}</span>
      </Button>
      <input
        ref={input}
        hidden
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
export function CoverField({
  value,
  onChange,
  disabled,
  onBusyChange,
}: {
  value: string;
  onChange: (url: string) => void;
  disabled: boolean;
  onBusyChange: (v: boolean) => void;
}) {
  const en = useEnglish();
  return (
    <ImageUploadButton onUploaded={onChange} disabled={disabled} onBusyChange={onBusyChange}>
      <label className="field">
        {en ? "Cover · paste or drop an image (10 MB)" : "封面 · 支持粘贴或拖入图片（10 MB）"}
        <input
          name="coverImage"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={en ? "Image URL" : "输入图片地址"}
        />
      </label>
      {value && (
        <>
          <AdminImagePreview src={value} alt={en ? "Cover" : "封面"} />
          <button type="button" className="textlink red" disabled={disabled} onClick={() => onChange("")}>
            {en ? "Remove" : "移除封面"}
          </button>
        </>
      )}
    </ImageUploadButton>
  );
}
