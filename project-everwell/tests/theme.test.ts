import { describe, expect, it } from 'vitest';
import { colour, contrast, FIELD, TOUCH, type } from '../src/ui/theme';

describe('accessibility rules from the spec', () => {
  it('keeps every text colour at 7:1 or better', () => {
    const pairs: [string, string][] = [
      ...[colour.text, colour.soft, colour.main, colour.red].flatMap(
        (ink): [string, string][] => [[ink, colour.page]],
      ),
      [colour.text, colour.bar],
      [colour.tab, colour.bar],
      [colour.main, colour.bar],
      [colour.text, colour.chosen],
      [colour.main, colour.chosen],
      [colour.onMain, colour.main],
      [colour.onMain, colour.mainPressed],
      [colour.onMain, colour.red],
      [colour.onMain, colour.redPressed],
      [colour.soft, colour.bar],
      [colour.tab, colour.page],
      ...Object.values(FIELD).map(({ paper, ink }): [string, string] => [ink, paper]),
    ];
    for (const [ink, paper] of pairs)
      expect(contrast(ink, paper), `${ink} on ${paper}`).toBeGreaterThanOrEqual(7);
  });

  it('has clear edges on things you can press, and big enough text and buttons', () => {
    expect(contrast(colour.edge, colour.page)).toBeGreaterThanOrEqual(3);
    for (const tab of ['Today', 'Move', 'Memory', 'Tech'] as const)
      expect(contrast(colour.main, FIELD[tab].paper), tab).toBeGreaterThanOrEqual(3);
    expect(type.body.size).toBeGreaterThanOrEqual(20);
    expect(TOUCH).toBeGreaterThanOrEqual(56);
  });
});
