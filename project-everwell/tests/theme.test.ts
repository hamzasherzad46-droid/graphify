import { describe, expect, it } from 'vitest';
import { colour, contrast, TOUCH, type } from '../src/ui/theme';

describe('accessibility rules from the spec', () => {
  it('keeps every text colour at 7:1 or better', () => {
    const pairs: [string, string][] = [
      ...[colour.text, colour.soft, colour.green, colour.red].flatMap(
        (ink): [string, string][] => [[ink, colour.page]],
      ),
      [colour.text, colour.bar],
      [colour.tab, colour.bar],
      [colour.green, colour.bar],
      [colour.text, colour.chosen],
      [colour.green, colour.chosen],
      [colour.onGreen, colour.green],
      [colour.onGreen, colour.greenPressed],
      [colour.onGreen, colour.red],
      [colour.onGreen, colour.redPressed],
    ];
    for (const [ink, paper] of pairs)
      expect(contrast(ink, paper), `${ink} on ${paper}`).toBeGreaterThanOrEqual(7);
  });

  it('has clear edges on things you can press, and big enough text and buttons', () => {
    expect(contrast(colour.edge, colour.page)).toBeGreaterThanOrEqual(3);
    expect(type.body.size).toBeGreaterThanOrEqual(20);
    expect(TOUCH).toBeGreaterThanOrEqual(56);
  });
});
