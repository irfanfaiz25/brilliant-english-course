import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { legacyRedirects } from "./src/config/legacy-redirects";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Uploaded images are served from the R2 bucket's domain when it is set (validated in src/lib/env.ts).
const mediaUrl = process.env.NEXT_PUBLIC_MEDIA_URL;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // A self-contained server for the Docker image (ADR-043), which sets NEXT_OUTPUT. Local runs and
  // CI keep the regular output so `next start` works.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  cacheComponents: true,
  partialPrefetching: true,
  // `next dev` would add its reminders to AGENTS.md only, which must stay identical to CLAUDE.md.
  experimental: { agentUpgrade: false },
  // Addresses of the old WordPress site (ADR-052).
  redirects: () => Promise.resolve(legacyRedirects),
  images: {
    remotePatterns: mediaUrl ? [new URL(`${mediaUrl.replace(/\/$/, "")}/**`)] : [],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
