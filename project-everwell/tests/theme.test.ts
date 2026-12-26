import { describe, expect, it } from 'vitest';
import { colour, contrast, TOUCH, type } from '../src/ui/theme';

describe('accessibility rules from the spec', () => {
  it('keeps every text colour at 7:1 or better', () => {
    const papers = [colour.page, colour.card, colour.soft, colour.softPressed];
    const pairs: [string, string][] = [
      ...papers.map((paper): [string, string] => [colour.text, paper]),
      [colour.quiet, colour.page],
      [colour.quiet, colour.card],
      [colour.quiet, colour.soft],
      [colour.text, colour.accent],
      [colour.text, colour.accentPressed],
      [colour.onMain, colour.main],
      [colour.onMain, colour.mainPressed],
      [colour.onMain, colour.red],
      [colour.onMain, colour.redPressed],
      [colour.red, colour.page],
      [colour.red, colour.card],
      [colour.accent, colour.main],
    ];
    for (const [ink, paper] of pairs)
      expect(contrast(ink, paper), `${ink} on ${paper}`).toBeGreaterThanOrEqual(7);
    // On its own pale red as well.
    expect(contrast(colour.red, colour.redSoft)).toBeGreaterThanOrEqual(7);
  });

  it('has clear edges on things you can press, and big enough text and buttons', () => {
    for (const paper of [colour.page, colour.card]) expect(contrast(colour.edge, paper)).toBeGreaterThanOrEqual(3);
    for (const paper of [colour.page, colour.card, colour.accent])
      expect(contrast(colour.main, paper)).toBeGreaterThanOrEqual(3);
    expect(type.body.size).toBeGreaterThanOrEqual(20);
    expect(Math.min(...Object.values(type).map(({ size }) => size))).toBeGreaterThanOrEqual(18);
    expect(TOUCH).toBeGreaterThanOrEqual(56);
  });
});
