export class ContentConflict extends Error {}

export class InvalidContent extends Error {
  field: string;
  reason: "invalid" | "invalidText" | "missingImage" | "required" | "tooLong" | "tooDeep";
  constructor(field: string, reason: InvalidContent["reason"] = "invalid") {
    super("Invalid content");
    this.field = field;
    this.reason = reason;
  }
}

const storageMessages = {
  databaseBusy: "数据库已由另一个应用进程使用，请联系管理员核对运行状态。",
  databaseChanged: "数据库已在外部变更，本次未写入，请刷新后核对。",
  databaseUnavailable: "数据存储暂不可用，请先刷新核对保存结果。",
  imageStorage: "图片存储暂不可用，请先核对图片库。",
  unconfirmed: "操作结果未确认，请先刷新核对。",
};

export class ContentStorageError extends Error {
  reason: keyof typeof storageMessages;
  constructor(reason: ContentStorageError["reason"]) {
    super(storageMessages[reason]);
    this.reason = reason;
  }
}

const fieldLabels: Record<string, string> = {
  title: "标题", content: "正文", slug: "文章地址", excerpt: "摘要", coverImage: "封面图片",
  path: "目录", tags: "标签", name: "名称", text: "摘录正文", source: "来源", description: "项目简介",
  url: "项目地址", sourceUrl: "源码地址", status: "状态", published: "发布状态", enabled: "启用状态",
};

// sql.js binds text through a NUL-terminated UTF-8 string. Neither embedded
// NULs nor lone UTF-16 surrogates can be round-tripped without losing text.
export function validSqlText(value: unknown): value is string {
  return typeof value === "string" && !/[\u0000\uD800-\uDFFF]/u.test(value);
}

export function checkText(field: string, value: unknown): asserts value is string {
  if (typeof value !== "string") throw new InvalidContent(field);
  if (!validSqlText(value)) throw new InvalidContent(field, "invalidText");
}

export function checkTextList(field: string, values: unknown): asserts values is string[] {
  if (!Array.isArray(values)) throw new InvalidContent(field);
  for (const value of values) checkText(field, value);
}

export function writeFailure(error: unknown) {
  if (error instanceof InvalidContent) {
    const { field, reason } = error;
    const label = fieldLabels[field] ?? "提交参数";
    const message = {
      invalid: label + "格式不正确，请检查后再提交。",
      invalidText: label + "中含有无法保存的字符，请检查原文。",
      missingImage: label + "引用的图片不存在，请重新上传或移除引用后再发布。",
      required: label + "不能为空。",
      tooLong: label + "超出允许长度。",
      tooDeep: "目录层级不能超过 12 层。",
    }[reason];
    return { field, reason, message };
  }
  const reason = error instanceof ContentStorageError ? error.reason : "unconfirmed";
  return { reason, message: storageMessages[reason] };
}

export function requireVersion(version: unknown): string {
  if (!validSqlText(version) || !version) throw new ContentConflict();
  return version;
}

// A second save in the same millisecond must invalidate the previous editor.
export function nextUpdatedAt(previous?: string) {
  return new Date(Math.max(Date.now(), (Date.parse(previous ?? "") || 0) + 1)).toISOString();
}
