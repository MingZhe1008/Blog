import { toString } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { isNoteSection } from "./note-labels";
import { visit } from "unist-util-visit";

const markdown = unified().use(remarkParse).use(remarkGfm).freeze();

// Match the reader's outline, including nested headings but ignoring fenced examples.
export function noteSections(content: string, title: string) {
  let count = 0;
  visit(markdown.parse(content), "heading", heading => {
    const name = toString(heading, { includeImageAlt: false }).trim();
    if (isNoteSection(name, title)) count++;
  });
  return count;
}
