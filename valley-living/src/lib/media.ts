/**
 * Resolves media paths. In production, images and 3D assets live in Cloudflare R2 behind a
 * custom domain (NEXT_PUBLIC_MEDIA_BASE_URL). Without it, the bundled files in /public/media are used.
 */
const base = (process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? "").replace(/\/$/, "");

export function mediaUrl(path: string): string {
  const clean = path.replace(/^\/+/, "");
  return base ? `${base}/${clean}` : `/${clean}`;
}
