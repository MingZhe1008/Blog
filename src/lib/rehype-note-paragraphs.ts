import { chapterLabel } from "./note-labels";

// Imported interview notes have a distinctive zero-width space followed by a
// tab and a circled number. Only join a split, plain-text answer in that format.
// Leave authored Markdown, links, hard breaks, headings and code untouched.
type Node = { type: string; tagName?: string; value?: string; children?: Node[] };

function plainParagraph(node?: Node) {
  if (node?.tagName !== "p" || node.children?.length !== 1) return;
  const [child] = node.children;
  if (child.type === "text") return child.value;
}

export default function rehypeNoteParagraphs() {
  return ({ children }: Node) => {
    if (!children) return;
    for (let i = 0; i < children.length; i++) {
      const node = children[i];
      if (/^h[1-6]$/.test(node.tagName ?? "") && node.children?.length === 1) {
        const text = node.children[0];
        // rehype-slug has already assigned the original anchor.
        if (text.type === "text" && text.value) text.value = chapterLabel(text.value);
        continue;
      }
      const value = plainParagraph(node);
      const match = value?.match(/^\u200b\t([①-⑳]\s*[^。！？：:\n]{1,32}[：:])(.+)$/u);
      if (!match) continue;
      const heading = match[1];
      let answer = match[2];
      const gap = children[i + 1];
      const next = plainParagraph(children[i + 2]);
      if (gap?.type === "text" && gap.value === "\n" && next &&
          answer.length >= 40 && /[\p{Script=Han}，]$/u.test(answer) &&
          /^\p{Script=Han}[^。！？\n]{0,80}[。！？]$/u.test(next)) {
        answer += next;
        children.splice(i + 1, 2);
      }
      children[i].children = [
        { type: "element", tagName: "strong", children: [{ type: "text", value: heading }] },
        { type: "element", tagName: "br" },
        { type: "text", value: answer },
      ];
    }
  };
}
