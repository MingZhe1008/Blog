"use client";
import { useState, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { isSessionExpired } from "@/lib/admin-session";
import { ImagePlus, Upload } from "lucide-react";
import { uploadImageFile } from "@/server-actions/upload";
import { AdminImagePreview } from "./admin-image-preview";
import { FormField } from "./admin-form";
import { safeProjectUrl } from "@/lib/admin-fields";
import { Button, useEnglish } from "./admin-ui";

type UploadProps = {
  onUploaded: (url: string) => void;
  onBusyChange: (v: boolean) => void;
  disabled?: boolean;
  primary?: boolean;
  children?: ReactNode;
};
export function ImageUploadButton({ onUploaded, onBusyChange, disabled, primary, children }: UploadProps) {
  const en = useEnglish(),
    notes = useTranslations("notes"),
    input = useRef<HTMLInputElement>(null),
    [busy, set] = useState(false),
    [over, drag] = useState(false),
    [error, fail] = useState("");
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
      if ("error" in res) fail(res.error);
      else onUploaded(res.url);
    } catch (error) {
      fail(isSessionExpired(error) ? notes("unauthorized")
        : en ? "Check the image library before retrying." : "上传未确认，请先核对图片库。");
    } finally {
      set(false);
      onBusyChange(false);
    }
  }
  return (
    <div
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
        className={primary ? "major" : "soft sm"}
        isDisabled={disabled || busy}
        onPress={() => input.current?.click()}
      >
        {primary ? <Upload /> : <ImagePlus />}
        {busy
          ? en
            ? "Uploading…"
            : "上传中…"
          : over
            ? en
              ? "Drop here"
              : "释放上传"
            : en
              ? "Upload image"
              : "上传图片"}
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
  id,
}: {
  value: string;
  onChange: (url: string) => void;
  disabled: boolean;
  onBusyChange: (v: boolean) => void;
  id?: string;
}) {
  const en = useEnglish();
  return (
    <ImageUploadButton onUploaded={onChange} disabled={disabled} onBusyChange={onBusyChange}>
      <label className="field">
        {en ? "Cover · paste or drop an image (10 MB)" : "封面 · 支持粘贴或拖入图片（10 MB）"}
        <FormField
          id={id}
          name="coverImage"
          value={value}
          disabled={disabled}
          onValue={onChange}
          placeholder={en ? "Image URL" : "输入图片地址"}
        />
      </label>
      {value && (
        <>
          {safeProjectUrl(value) && <AdminImagePreview src={value} alt={en ? "Cover" : "封面"} />}
          <button type="button" className="textlink red" disabled={disabled} onClick={() => onChange("")}>
            {en ? "Remove" : "移除封面"}
          </button>
        </>
      )}
    </ImageUploadButton>
  );
}
