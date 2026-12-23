import { describe, expect, it } from "vitest";
import { OBSTACLES, ROOM, SPOTS, canStand, route } from "./plan";
const start: [number, number] = [1.75, 2.42];
describe("walking round the studio", () => {
  it("starts somewhere a person can stand", () => expect(canStand(...start)).toBe(true));
  it("has every spot on clear floor", () => { for (const p of Object.values(SPOTS)) expect(canStand(...p), p.join()).toBe(true); });
  it("never lets you stand in furniture or outside", () => {
    for (const [x, y, w, d] of OBSTACLES) expect(canStand(x + w / 2, y + d / 2)).toBe(false);
    expect(canStand(-1, 1)).toBe(false); expect(canStand(ROOM.w + 1, 1)).toBe(false);
  });
  it("reaches the window and the shower room through the door", () => {
    const w = route(start, [5.2, 2.1]).at(-1)!; expect(Math.hypot(w[0] - 5.2, w[1] - 2.1)).toBeLessThan(0.3);
    const s = route(start, [1.4, 1.0]).at(-1)!; expect(s[1]).toBeLessThan(1.3);
  });
  it("stops short of furniture instead of walking through it", () => {
    const e = route(start, [4.5, 0.6]).at(-1)!; expect(canStand(...e)).toBe(true);
  });
});
