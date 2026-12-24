import type { NextConfig } from "next";

/**
 * Two builds come from this one codebase.
 *
 * The default is the hosted app: a server with accounts, a database and the
 * Claude API key kept server-side.
 *
 * With STATIC_EXPORT=1 (see scripts/build-pages.mjs) it builds a static site
 * for GitHub Pages that runs entirely in the browser. That build uses only the
 * `*.static.tsx` pages, and swaps the two modules that talk to a server for
 * their in-browser versions.
 */
const staticExport = process.env.STATIC_EXPORT === "1";
const basePath = (process.env.PAGES_BASE_PATH ?? "").replace(/\/$/, "");

const hosted: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

const browserOnly: NextConfig = {
  output: "export",
  basePath: basePath || undefined,
  trailingSlash: true,
  pageExtensions: ["static.tsx"],
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  turbopack: {
    resolveAlias: {
      "@/lib/platform": "./src/lib/platform/browser.ts",
      "@/lib/client": "./src/lib/browser/client.ts",
    },
  },
};

export default staticExport ? browserOnly : hosted;
