import type { NextConfig } from "next";

// Static export keeps the demo deployable anywhere (Cloudflare Pages, R2 + CDN, any static host).
// Remove `output` when server features (API routes, Supabase auth callbacks) are added.
const config: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  trailingSlash: true,
};

export default config;
