import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const supabase = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const supabaseWs = supabase.replace(/^http/, "ws");

/**
 * Content-Security-Policy. Scripts are limited to this origin (Next.js and
 * the theme script need inline bootstrapping, hence 'unsafe-inline' without
 * nonces). Images may come from any https host because agencies paste image
 * links into quotations. Connections are limited to this app and Supabase.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https:${isDev ? " http:" : ""}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabase} ${supabaseWs}${isDev ? " ws: http://localhost:* http://127.0.0.1:*" : ""}`.trim(),
  "frame-src https://www.youtube.com https://player.vimeo.com https://www.loom.com",
  "frame-ancestors 'self'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Dev-only Next.js badge: keep it away from the sidebar account row (bottom-left).
  devIndicators: { position: "bottom-right" },
  // Lets a second local server (e.g. a test run) build into its own folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  experimental: {
    // Tree-shake icon imports so each page ships only the icons it uses.
    optimizePackageImports: ["lucide-react"],
    // Re-use visited pages for a short time so back/forward and sidebar
    // navigation feel instant while data stays fresh.
    staleTimes: { dynamic: 30, static: 300 },
  },
  async redirects() {
    return [
      // The AI Copilot page merged into Home (the AI workspace). The query (?tool=…) is carried over.
      // An HTTP redirect, not one during rendering: redirecting mid-stream breaks the client router.
      { source: "/dashboard/ai", destination: "/dashboard/home", permanent: false },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Customer quotation links and the API must never be cached by shared proxies.
      { source: "/q/:token*", headers: [{ key: "Cache-Control", value: "private, no-store" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      { source: "/help/:file*.png", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
    ];
  },
};

export default nextConfig;
