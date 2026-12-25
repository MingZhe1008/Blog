import readingTime from "reading-time";

export function readingMinutes(markdown: string) {
  return Math.max(1, Math.ceil(readingTime(markdown, { wordsPerMinute: 240 }).minutes));
}
