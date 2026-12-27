export function articleListPath({ tag, query, page }: { tag?: string; query?: string; page?: number } = {}) {
  const params = new URLSearchParams();
  if (tag) params.set("tag", tag);
  if (query?.trim()) params.set("q", query.trim());
  if (page && page > 1) params.set("page", String(page));
  return "/articles" + (params.size ? "?" + params : "");
}
