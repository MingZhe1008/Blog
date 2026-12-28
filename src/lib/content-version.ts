export class ContentConflict extends Error {}

export class InvalidContent extends Error {
  field: string;
  reason: "invalid" | "invalidText" | "missingImage";
  constructor(field: string, reason: InvalidContent["reason"] = "invalid") {
    super("Invalid content");
    this.field = field;
    this.reason = reason;
  }
}

// sql.js binds text through a NUL-terminated UTF-8 string. Neither embedded
// NULs nor lone UTF-16 surrogates can be round-tripped without losing text.
export function checkText(field: string, value: unknown): asserts value is string {
  if (typeof value !== "string") throw new InvalidContent(field);
  if (/[\u0000\uD800-\uDFFF]/u.test(value)) throw new InvalidContent(field, "invalidText");
}

export function checkTextList(field: string, values: unknown): asserts values is string[] {
  if (!Array.isArray(values)) throw new InvalidContent(field);
  for (const value of values) checkText(field, value);
}

export function invalidFields(error: unknown) {
  return error instanceof InvalidContent ? { field: error.field, reason: error.reason } : {};
}

export function requireVersion(version: unknown): string {
  if (typeof version !== "string" || !version || /[\u0000\uD800-\uDFFF]/u.test(version)) throw new ContentConflict();
  return version;
}

// A second save in the same millisecond must invalidate the previous editor.
export function nextUpdatedAt(previous?: string) {
  return new Date(Math.max(Date.now(), (Date.parse(previous ?? "") || 0) + 1)).toISOString();
}
