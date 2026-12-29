import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { BASE_PATH } from "./src/lib/site-paths";
import { navigationCacheSeconds } from "./src/lib/navigation-cache";

// A 10 MB file also needs room for multipart headers at both request stages.
const actionBodyLimit = "11mb";
const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  serverExternalPackages: ["sql.js"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
    ],
  },
  experimental: {
    mdxRs: true,
    // Reuse a recently visited page in this tab, including the initial URL.
    // Bound full Link prefetches too. Writes still invalidate the router cache.
    staleTimes: { dynamic: navigationCacheSeconds, static: navigationCacheSeconds },
    middlewareClientMaxBodySize: actionBodyLimit,
    serverActions: {
      bodySizeLimit: actionBodyLimit,
    },
  },
};

export default function config(phase: string): NextConfig {
  return { ...nextConfig, distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next" };
}
