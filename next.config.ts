import type { NextConfig } from "next";

// GitHub Pages serves project sites from /<repo-name>; the deploy workflow sets this.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  // Fully static build (out/) so it can be hosted on GitHub Pages.
  // Note: cacheComponents / partialPrefetching are not supported with static export.
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
