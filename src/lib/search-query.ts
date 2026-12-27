// Preserve the API's 100 UTF-16 unit limit without cutting a supplementary character in half.
export function searchQuery(value: string | null) {
  return (value ?? "").trim().slice(0, 100).replace(/[\uD800-\uDBFF]$/, "");
}
