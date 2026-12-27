export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function safeProjectUrl(value: string) {
  if (!value) return true;
  if (value !== value.trim() || /[\t\n\r\\]/.test(value)) return false;
  if (value.startsWith("/")) return !value.startsWith("//");
  try {
    return /^https?:\/\//i.test(value) && !!new URL(value).hostname;
  } catch {
    return false;
  }
}
export function validSlug(value: string) {
  const slug = value.trim();
  return (
    !!slug && !/[/?#\\\u0000-\u001f]/.test(slug) && ![".", ".."].includes(slug) && !/[\uD800-\uDFFF]/u.test(slug)
  );
}
export function splitTags(value: string) {
  return [
    ...new Set(
      value
        .split(/[,，]/)
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
}
