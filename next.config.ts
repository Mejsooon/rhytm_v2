import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The CSV import sends up to 5,000 rows in one server action (a file up to 1 MB, more once split into values)
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // Old addresses: the "Kategorie kalendarza" tab is now "Kalendarz"; the page list and the "Nowa strona" wizard are
  // now "Więcej"
  async redirects() {
    return [
      { source: "/ustawienia/kategorie", destination: "/ustawienia/kalendarz", permanent: true },
      { source: "/strony", destination: "/wiecej", permanent: true },
      { source: "/strony/nowa", destination: "/wiecej", permanent: true },
    ];
  },
  // Push notification service worker: always fresh (no cache), so fixes arrive at once
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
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

export default nextConfig;
