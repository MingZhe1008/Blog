// Keep the stored tag (and its URL) intact when displaying product names.
const names = new Map([["codex", "Codex"], ["orca", "Orca"], ["git", "Git"]]);

export function articleTagLabel(tag: string) {
  return tag.replace(/^\S+/, word => names.get(word) ?? word);
}
