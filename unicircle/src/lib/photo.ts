/**
 * Profile photos: choose one, make it a small square, and check it before anyone else sees it.
 *
 * The check runs on the UniCircle server (POST /safety/photo), which turns down sexual content and
 * nudity, racism and hate symbols, violence and gore, terrorist or extremist material, threatening
 * weapons, self-harm and drugs. Nothing is decided on the phone. If the server can't be reached, the
 * photo is kept as "waiting": you see it, everyone else keeps seeing your initials until it passes.
 */
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const API_URL = process.env.EXPO_PUBLIC_UNICIRCLE_API_URL?.replace(/\/$/, '');
export const photoChecksOnline = !!API_URL;

export interface PickedPhoto {
  uri: string; // data:image/jpeg;base64,...
  base64: string;
}

/** Opens the photo library and returns a 512×512 JPEG, or null if they cancelled. */
export async function pickPhoto(): Promise<PickedPhoto | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  const side = Math.min(a.width || 512, a.height || 512);
  const ctx = ImageManipulator.manipulate(a.uri);
  if (a.width && a.height && a.width !== a.height) {
    ctx.crop({ originX: Math.round((a.width - side) / 2), originY: Math.round((a.height - side) / 2), width: side, height: side });
  }
  ctx.resize({ width: 512, height: 512 });
  const img = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.82, base64: true });
  const base64 = img.base64 || '';
  if (!base64) throw new Error('Could not read that photo');
  return { uri: `data:image/jpeg;base64,${base64}`, base64 };
}

export type PhotoCheck = { result: 'ok' } | { result: 'rejected'; reason: string; category: string } | { result: 'waiting' } | { result: 'busy'; reason: string };

/** Asks the server whether the photo is allowed. Never says "ok" unless the server did. */
export async function checkPhoto(base64: string): Promise<PhotoCheck> {
  if (!API_URL) return { result: 'waiting' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const res = await fetch(`${API_URL}/safety/photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: base64 }),
      signal: ctrl.signal,
    });
    if (res.status === 429) return { result: 'busy', reason: (await res.json().catch(() => ({})))?.error || 'Too many photos tried. Try again later.' };
    if (!res.ok) return { result: 'waiting' };
    const v = (await res.json()) as { allowed?: boolean; category?: string; reason?: string };
    if (v.allowed === true) return { result: 'ok' };
    return { result: 'rejected', reason: v.reason || 'This photo can’t be used.', category: v.category || 'other' };
  } catch {
    return { result: 'waiting' };
  } finally {
    clearTimeout(timer);
  }
}

/** Plain-English headline for a turned-down photo. */
export const REJECT_TITLE: Record<string, string> = {
  sexual: 'Sexual content isn’t allowed',
  nudity: 'Nudity isn’t allowed',
  hate: 'Racism and hate aren’t allowed',
  violence: 'Violent content isn’t allowed',
  terrorism: 'Extremist content isn’t allowed',
  weapons: 'Weapons aren’t allowed',
  self_harm: 'This photo can’t be used',
  drugs: 'Drug content isn’t allowed',
  harassment: 'This photo can’t be used',
  other: 'This photo can’t be used',
};
