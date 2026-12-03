# UNDO brand identity

**UNDO — Meet Differently.**

## Idea

Most apps ask you to keep swiping inside the same loop. UNDO *undoes* the loop: it opens the circle.
The symbol, called **the Opening**, is a ring with a gap and a single dot standing in the gap — a person
stepping into a circle of new people. It is also the Discovery Wheel seen from above, and the shared
circle of Mutuals. It replaces the "O" in the wordmark.

## Assets

| File | Use |
| --- | --- |
| `undo-wordmark.svg` | Primary logo on light backgrounds |
| `undo-wordmark-on-ink.svg` | Primary logo on dark backgrounds |
| `undo-symbol.svg`, `undo-symbol-on-ink.svg` | Symbol alone (avatars, favicons, small spaces) |
| `undo-app-icon.svg` | App icon master (1024 × 1024) |
| `undo-adaptive-foreground.svg` | Android adaptive icon foreground (symbol inside the safe zone) |

The letters are drawn geometry (not set in a font), built on a 100-unit cap height with a 20-unit
stroke. Clear space around the logo: at least the width of the ring's stroke × 2 on every side.
Minimum size: 72 px wide for the wordmark, 20 px for the symbol.

Don't: recolour the letters with the accent, add gradients, outline the logo, rotate the Opening, move
the dot out of the gap, or set "UNDO" in a typeface to imitate the logo.

## Colour

| Token | Hex | Role |
| --- | --- | --- |
| Ink | `#121216` | Text, dark surfaces, the logo |
| Paper | `#F6F3EE` | Light background (warm, never pure white) |
| Cobalt | `#3A3DFF` | Primary actions, links, selection (white text on Cobalt: 6.4:1) |
| Cobalt Light | `#9A9DFF` | Cobalt's role on dark surfaces (7.7:1 on Ink) |
| Flare | `#FF5A3C` | The human moment: likes, matches, the logo's dot. Ink text on Flare only (6.0:1); never white text |
| Lime | `#D4F25C` | Highlights and "new" markers on dark surfaces; Ink text on Lime (14.8:1) |
| Graphite | `#5C5C66` | Secondary text on Paper (6.0:1) |
| Mist | `#A3A3AD` | Secondary text on Ink (7.5:1) |
| Line | `#E4DFD6` | Hairlines and borders on Paper |
| Success / Warning / Danger | `#1E7F4F` / `#9A5200` / `#C8321E` | Status (all ≥ 4.5:1 on Paper) |

Rules: one accent per screen region; no gradients on UI surfaces; Flare is for people and feelings,
Cobalt is for actions and the system. Every text/background pair used in the app is checked for WCAG
AA contrast by an automated test (`packages/shared/src/tokens.test.ts`).

## Typography

| Role | Typeface | Licence |
| --- | --- | --- |
| Display (headings, numbers, the Wheel) | **Bricolage Grotesque** (700, 800) | SIL Open Font License |
| Text and UI | **Inter** (400, 500, 600, 700) | SIL Open Font License |

Display is used large and sparingly (screen titles, match moments, empty states). Everything a user
reads or taps uses Inter. Both support Latin, Latin Extended and (Inter) Cyrillic and Greek; for
Arabic, Chinese, Japanese, Korean and Devanagari the platform's system fonts are used.

Type scale (pt): 34 / 28 / 22 display; 17 body; 15 secondary; 13 caption; 11 overline (caps, +0.8
tracking).

## Shape, space, motion

- Corner radius 14 for cards and inputs, full pills for buttons and chips, 28 for sheets.
- 4-point spacing grid (4, 8, 12, 16, 20, 24, 32, 48).
- Motion is purposeful: 180–240 ms ease-out for UI; real physics (decay with friction) only for the
  Wheel; every animation has a reduced-motion alternative.

## Voice

Direct, warm, a little witty; never crude, never "swipe culture". Say what will happen ("We'll check
your age with our partner. We only get the result."). Short sentences. British English for the UK.
