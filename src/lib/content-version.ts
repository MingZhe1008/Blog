export class ContentConflict extends Error {}

export function requireVersion(version: unknown): string {
  if (typeof version !== "string" || !version) throw new ContentConflict();
  return version;
}

// A second save in the same millisecond must invalidate the previous editor.
export function nextUpdatedAt(previous?: string) {
  return new Date(Math.max(Date.now(), (Date.parse(previous ?? "") || 0) + 1)).toISOString();
}
