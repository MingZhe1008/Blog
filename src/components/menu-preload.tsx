import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { headers } from "next/headers";
import { sitePath } from "@/lib/site-paths";

// During hydration the App Router hasn't yet discovered the next route's
// scripts. Give priority to the current page and preload only small list
// entries, never an editor, a document or any data.
const targets = {
  "/(main)": ["articles/layout", "articles/page", "notes/layout"],
  "/admin": ["notes/page", "projects/page", "excerpts/page", "images/page"],
};
type Area = keyof typeof targets;

// The manifest contains immutable asset names for this production build.
// Other bundlers and development builds fall back to normal route loading.
async function readManifest(): Promise<Record<string, string[]>> {
  try {
    const file = join(process.cwd(), ".next", "app-build-manifest.json");
    const { pages } = JSON.parse(await readFile(file, "utf8"));
    return pages ?? {};
  } catch {
    return {};
  }
}
let manifest: ReturnType<typeof readManifest> | undefined;

export async function MenuPreload({ area }: { area: Area }) {
  if (process.env.NODE_ENV !== "production") return null;
  const request = await headers();
  if (request.has("rsc") || request.get("save-data") === "on") return null;
  manifest ??= readManifest();
  const pages = await manifest;
  const assets = (route: string) => Array.isArray(pages[route]) ? pages[route] : [];
  const current = new Set(["/layout", area + "/layout", area + "/page"].flatMap(assets));
  const scripts = new Set(targets[area].flatMap(route => assets(area + "/" + route)));
  return [...scripts].filter(path => !current.has(path) && /^static\/chunks\/[\w()/-]+\.js$/.test(path))
    .map(path => <link key={path} rel="preload" as="script" href={sitePath("/_next/" + path)} fetchPriority="low" />);
}
