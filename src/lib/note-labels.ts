// Typography is display-only. Never change stored Markdown, paths or hash targets.
export function noteTitle(title: string) {
  return title.replace(/^mq(?=[\s\u4e00-\u9fff]|$)/, "MQ").replace(/([A-Za-z0-9])(?=[\u4e00-\u9fff])/g, "$1 ");
}

// Keep the number on known imported chapter titles. Versions and years are literal.
export function chapterLabel(text: string) {
  return text.replace(/^(\d{1,2})\s*(基础知识|基础篇|事务管理|循环依赖|aop原理)$/i, "$1　$2");
}

export function isNoteSection(heading: string, title: string) {
  const name = heading.trim();
  return !!name && chapterLabel(name) !== chapterLabel(title.trim());
}

export function outlineLabel(title: string) {
  const item = title.match(/^(\d{1,3})(?:[、．)）]|\.(?!\d))\s*(?=.)/);
  if (item) return { number: item[1].padStart(2, "0"), label: title.slice(item[0].length) };
  return { number: "", label: chapterLabel(title) };
}
