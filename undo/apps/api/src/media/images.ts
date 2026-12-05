import sharp, { type OutputInfo } from 'sharp';
import { HttpError } from '../errors';
import { sha256 } from '../lib/crypto';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MIN_SIDE = 200;
const FULL_SIDE = 1440;
const THUMB_SIDE = 400;
const ACCEPTED = new Set(['jpeg', 'png', 'webp']);

/**
 * A 24-pixel copy with a blur on top, for showing that a chat photo exists before the recipient
 * chooses to view it. At this size nothing in the photo can be made out.
 */
export async function blurredPreview(full: Buffer): Promise<Buffer> {
  return sharp(full).resize({ width: 24, height: 24, fit: 'inside' }).blur(1.2).jpeg({ quality: 60 }).toBuffer();
}

export interface ProcessedPhoto {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  sha256: Buffer;
}

/**
 * Decodes and re-encodes an uploaded photo. Re-encoding drops all metadata (EXIF, GPS, XMP,
 * ICC), applies the EXIF orientation first, and caps the pixel count to stop decompression bombs.
 */
export async function processPhoto(input: Buffer): Promise<ProcessedPhoto> {
  let format: string | undefined;
  try {
    const meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
    format = meta.format;
  } catch {
    throw new HttpError(415, 'unsupported_image', 'That file is not a photo we can read. Use JPEG, PNG or WebP.');
  }
  if (!format || !ACCEPTED.has(format)) {
    throw new HttpError(415, 'unsupported_image', 'Use a JPEG, PNG or WebP photo.');
  }

  const base = () => sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' }).rotate();
  let full: { data: Buffer; info: OutputInfo };
  let thumb: Buffer;
  try {
    full = await base()
      .resize({ width: FULL_SIDE, height: FULL_SIDE, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    thumb = await base()
      .resize({ width: THUMB_SIDE, height: THUMB_SIDE, fit: 'cover', position: 'attention' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new HttpError(422, 'image_unreadable', 'We could not process that photo. Try a different one.');
  }
  if (full.info.width < MIN_SIDE || full.info.height < MIN_SIDE) {
    throw new HttpError(422, 'image_too_small', `Photos must be at least ${MIN_SIDE}×${MIN_SIDE} pixels.`);
  }
  return { full: full.data, thumb, width: full.info.width, height: full.info.height, sha256: sha256(input) };
}
