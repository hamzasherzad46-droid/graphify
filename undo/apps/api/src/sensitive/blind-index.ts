import { createHmac } from 'node:crypto';
import { ETHNIC_GROUPS, SKIN_TONES, type EthnicGroup, type SkinTone } from '@undo/shared';

/**
 * Keyed blind indexes for ethnicity and skin tone (docs/07-system-architecture.md).
 *
 * Each value is stored as HMAC-SHA-256(key, field and value), never as text, so a copy of the
 * database alone does not say who shared what, while equality filtering still works in SQL.
 * With the key, the small set of possible values can be checked one by one, which is how a
 * person's own choices are shown back to them and put in their data export.
 *
 * Known limit, recorded for the DPIA: equal values give equal codes, so a database copy shows
 * which accounts share a value (not what it is).
 */
type Field = 'ethnic_group' | 'skin_tone';

export class SensitiveCodec {
  private readonly byHex = new Map<string, { field: Field; value: string | number }>();

  constructor(private readonly key: Buffer) {
    for (const g of ETHNIC_GROUPS) this.byHex.set(this.index('ethnic_group', g).toString('hex'), { field: 'ethnic_group', value: g });
    for (const t of SKIN_TONES) this.byHex.set(this.index('skin_tone', t).toString('hex'), { field: 'skin_tone', value: t });
  }

  private index(field: Field, value: string | number): Buffer {
    return createHmac('sha256', this.key).update(`undo.sensitive.v1\u0000${field}\u0000${value}`).digest();
  }

  ethnicGroup(g: EthnicGroup): Buffer {
    return this.index('ethnic_group', g);
  }

  skinTone(t: SkinTone): Buffer {
    return this.index('skin_tone', t);
  }

  /** Codes made with another key (after a key change) are not recognised and are left out. */
  decodeEthnicGroups(codes: Buffer[]): EthnicGroup[] {
    const found = new Set<EthnicGroup>();
    for (const c of codes) {
      const hit = this.byHex.get(c.toString('hex'));
      if (hit?.field === 'ethnic_group') found.add(hit.value as EthnicGroup);
    }
    return ETHNIC_GROUPS.filter((g) => found.has(g));
  }

  decodeSkinTones(codes: Buffer[]): SkinTone[] {
    const found = new Set<SkinTone>();
    for (const c of codes) {
      const hit = this.byHex.get(c.toString('hex'));
      if (hit?.field === 'skin_tone') found.add(hit.value as SkinTone);
    }
    return SKIN_TONES.filter((t) => found.has(t));
  }
}
