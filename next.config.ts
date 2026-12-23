import type { NextConfig } from "next";

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

// Which addresses the browser may load from and send to. Scripts stay with 'unsafe-inline': a nonce needs every page
// rendered per request, which cacheComponents does not do (docs: guides/content-security-policy).
const csp = [
  "default-src 'self'",
  // Turnstile on the sign-in screens
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "frame-src https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase}`,
  "font-src 'self' data:",
  "media-src 'self' blob:",
  // Map tiles in the travel section
  `connect-src 'self' blob: ${supabase} https://tiles.openfreemap.org`,
  "worker-src 'self' blob:",
  // Google sign-in goes from our form through Supabase to Google
  `form-action 'self' ${supabase} https://accounts.google.com`,
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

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
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // The microphone is for voice notes
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)" },
        ],
      },
      // Push notification service worker: always fresh (no cache), so fixes arrive at once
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
