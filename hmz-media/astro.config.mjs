import { defineConfig } from "astro/config";
// Set PUBLIC_SITE_URL to the real address before launch so previews and canonical links are right.
export default defineConfig({ site: process.env.PUBLIC_SITE_URL || "http://localhost:4321", trailingSlash: "ignore", build: { inlineStylesheets: "always" }, devToolbar: { enabled: false } });
