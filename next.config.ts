import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { BASE_PATH } from "./src/lib/site-paths";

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
    middlewareClientMaxBodySize: actionBodyLimit,
    serverActions: {
      bodySizeLimit: actionBodyLimit,
    },
  },
};

export default function config(phase: string): NextConfig {
  return { ...nextConfig, distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next" };
}
