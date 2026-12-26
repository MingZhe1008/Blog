import { MDXRemote, type MDXRemoteProps } from "next-mdx-remote/rsc";
import rehypePrettyCode from "rehype-pretty-code";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import remarkGfm from "remark-gfm";
import rehypeNoteParagraphs from "@/lib/rehype-note-paragraphs";
import rehypeSitePaths from "@/lib/rehype-site-paths";
import { sitePath, contentUrl } from "@/lib/site-paths";

export function MDXContent({ source, note = false }: { source: string; note?: boolean }) {
  return (
    <div className="prose">
      <MDXRemote
        source={source}
        components={{ img: ({ src, ...props }) => <img {...props} src={typeof src === "string" ? sitePath(src) : src} />, a: ({ href, ...props }) => <a {...props} href={typeof href === "string" ? contentUrl(href) : href} /> }}
        options={{
          mdxOptions: {
            remarkPlugins: [remarkGfm],
            rehypePlugins: [
              rehypeSitePaths,
              rehypeSlug,
              ...(note ? [rehypeNoteParagraphs] : []),
              [rehypeAutolinkHeadings, { behavior: "wrap" }],
              [
                rehypePrettyCode,
                {
                  theme: { dark: "github-dark-dimmed", light: "github-light" },
                  keepBackground: false,
                },
              ],
            ],
          },
        }}
      />
    </div>
  );
}
