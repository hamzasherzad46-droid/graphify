# Valley Living

Website and brand for **Valley Living**, a UK property technology and digital property services company: architectural photography, interactive 3D visualisation, a transformation studio and a curated property marketplace.

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # search interpretation, matching and data checks
npm run lint && npm run typecheck
npm run build        # static export to out/
```

## Design

British heritage with modern architectural minimalism.

| Token | Hex | Use |
| --- | --- | --- |
| Deep olive | `#343A35` | Primary actions, feature sections, footer |
| Graphite | `#303438` | Text, rules, selected states |
| Parchment | `#E8E5DC` | Alternate sections, 3D backdrop |
| Concrete grey | `#8D969A` | Secondary text, plan lines |
| Architectural white | `#F5F5F1` | Page background |

- **Type**: Libre Caslon Display and Libre Caslon Text (an English serif tradition) for headings; Instrument Sans for interface and body text.
- **Form**: square corners, 1px hairlines, a 12-column grid, hairline section headers. No gradients, glows or rounded cards.
- **Motion**: content rises gently into view where the browser supports scroll timelines; photographs zoom slowly on hover; camera moves in the 3D viewer ease over 900 ms. All motion respects `prefers-reduced-motion`.

Tokens live in `src/app/globals.css` (`@theme`), and the shared components are in `src/components/`.

## Getting around

Short pages, with everything one or two taps away.

- **Phones and tablets** have a fixed tab bar (`BottomNav.tsx`): Home, Search, Browse, 3D, Studio. A listing swaps it for its price and "Arrange a viewing".
- **Tabs** (`Tabs.tsx`) replace long stacked sections. The open tab follows the URL hash, so `/properties/<slug>/#plans` or `/services/#web` can be linked directly. Every panel stays in the HTML.
- **Swipe rows** (`.rail` in `globals.css`) become grids from tablet width up. The next card always peeks in.
- **Marketplace filters** sit in one row on desktop and open as a bottom sheet on phones.

Keep phone pages under about five screens (4,200px at 390px wide). If a page grows past that, add a tab or a swipe row before adding another section.

## Structure

Each product area is an independent feature module, so it can be developed, tested or extracted on its own:

```
src/
  app/                    Routes (Next.js App Router, statically exported)
  components/             Header, tab bar, tabs, footer, wordmark, section and page headers
  data/                   Demonstration listings, floor plans, categories, photo credits
  features/
    marketplace/          Types, repository (data access), cards, gallery, filters
    search/               Natural-language interpretation and honest matching
    viewer3d/             Three.js scene, procedural furniture, layouts, SVG floor plans
    studio/               Transformation studio: options and measured drawings
    enquiries/            Corporate proposal and contact forms, submission adapter
  lib/                    Formatting, media URLs (Cloudflare R2), Supabase client
supabase/schema.sql       Tables and row-level security for listings, photos, clients, enquiries
```

- **Marketplace.** Every page reads listings through `features/marketplace/repository.ts`. Swapping the demo array for Supabase queries changes nothing else. Corporate client websites are the same components filtered by `client_id` (see `clients` in the schema).
- **Property search.** `interpret.ts` turns a brief into structured `Criteria`. `match.ts` scores only real listings and reports reasons and compromises. Sponsored listings are kept out of the organic ranking. A language-model interpreter can replace `interpret()` as long as it returns the same `Criteria` shape; it can never add listings or facts.
- **3D viewer.** `scene.ts` builds walls, door openings, steel-framed windows, floors and ceilings directly from a listing's floor-plan rectangles (`geometry.ts`). `layouts.ts` furnishes any plan from its room types, `furniture.ts` builds the furniture procedurally, and `FloorPlanSvg.tsx` draws the same data as a plan. Three.js loads only when a visitor opens a model.
- **Transformation studio.** Measured elevations and a plan of a demonstration Edwardian semi, with nine options, a before-and-after divider and indicative areas. Every view carries the conceptual-visualisation notice.

## Services

| Service | Configuration | Without it |
| --- | --- | --- |
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Bundled demo data. Enquiries are saved in the browser and the confirmation says so. |
| Cloudflare R2 | `NEXT_PUBLIC_MEDIA_BASE_URL` (public bucket domain) | Images are served from `public/media/`. |

Copy `.env.example` to `.env.local`. Upload `public/media/` to the bucket with the same keys to move images to R2.

## Honesty rules built into the product

- All bundled listings are demonstrations (`demo: true`) and are labelled on every card, listing, search result and form.
- Search never generates availability, prices, specifications or locations. "No match" is a valid answer.
- Sponsored listings are labelled and shown separately in both browse and search.
- Studio drawings are labelled as conceptual, not approved architectural or structural plans.
- Photographs illustrate the type of property described. Sources and licences are listed on `/credits/` and in `docs/PHOTOGRAPHY.md`.
