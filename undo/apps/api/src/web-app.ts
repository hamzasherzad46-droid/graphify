import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.ttf', '.otf', '.txt', '.webmanifest']);

interface WebFile {
  type: string;
  body: Buffer;
  gzip: Buffer | null;
  /** Bundles and assets have content hashes in their paths, so they never change. */
  immutable: boolean;
}

async function listFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full)));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

/** Reads the exported web app into memory. Only these files can ever be served. */
export async function loadWebApp(dir: string): Promise<Map<string, WebFile>> {
  const root = resolve(dir);
  const files = new Map<string, WebFile>();
  for (const full of await listFiles(root)) {
    const path = relative(root, full).split(sep).join('/');
    const ext = extname(path).toLowerCase();
    const body = await readFile(full);
    const gzip = COMPRESSIBLE.has(ext) && body.length > 1024 ? gzipSync(body, { level: 9 }) : null;
    files.set(path, {
      type: TYPES[ext] ?? 'application/octet-stream',
      body,
      gzip: gzip && gzip.length < body.length ? gzip : null,
      immutable: path.startsWith('_expo/static/') || path.startsWith('assets/'),
    });
  }
  if (!files.has('index.html')) throw new Error(`WEB_APP_DIR has no index.html: ${root}`);
  return files;
}

/**
 * A single `bytes=start-end` range (Safari will not play audio without range support).
 * Returns null for anything else, which is then answered with the whole file.
 */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | 'unsatisfiable' | null {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start: number;
  let end: number;
  if (m[1] === '') {
    // Suffix range: the last N bytes.
    const n = Number(m[2]);
    if (n === 0) return 'unsatisfiable';
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return 'unsatisfiable';
  return { start, end };
}

/**
 * Serves the exported web app from the API's own address, so one service hosts both and the app
 * needs no separate API address. Unknown paths without a file extension get index.html, because
 * the app does its own routing; API paths keep their JSON 404s.
 */
export async function registerWebApp(app: FastifyInstance, dir: string): Promise<void> {
  const files = await loadWebApp(dir);
  app.get<{ Params: { '*': string } }>('/*', async (req, reply) => {
    let path: string;
    try {
      path = decodeURIComponent(req.params['*'] ?? '');
    } catch {
      return reply.callNotFound();
    }
    if (path === 'v1' || path.startsWith('v1/')) return reply.callNotFound();
    const hit = files.get(path);
    if (!hit && extname(path)) return reply.callNotFound();
    const file = hit ?? files.get('index.html')!;
    reply
      .type(file.type)
      .header('cache-control', file.immutable ? 'public, max-age=31536000, immutable' : 'no-cache')
      .header('vary', 'accept-encoding');
    if (file.type.startsWith('text/html')) reply.header('x-frame-options', 'DENY');
    if (hit && !file.gzip) {
      reply.header('accept-ranges', 'bytes');
      const range = parseRange(req.headers.range, file.body.length);
      if (range === 'unsatisfiable') {
        return reply.code(416).header('content-range', `bytes */${file.body.length}`).send();
      }
      if (range) {
        return reply
          .code(206)
          .header('content-range', `bytes ${range.start}-${range.end}/${file.body.length}`)
          .send(file.body.subarray(range.start, range.end + 1));
      }
    }
    const acceptsGzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
    if (file.gzip && acceptsGzip) return reply.header('content-encoding', 'gzip').send(file.gzip);
    return reply.send(file.body);
  });
}
