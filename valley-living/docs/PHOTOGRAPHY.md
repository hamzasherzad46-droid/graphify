# Photography

The demonstration listings use licensed stock and Wikimedia Commons photographs as stand-ins. They illustrate the kind of building each listing describes; they are not photographs of those properties. Every image is credited on `/credits`, generated from `src/data/credits.ts`.

## Sources in this build

- **Wikimedia Commons** exteriors of British buildings, used under their CC BY / CC BY-SA licences with author attribution.
- **Unsplash** interiors, used under the Unsplash Licence.

Commons originals were fetched at roughly 960px wide, so the home hero is a split layout rather than a full-bleed image.

## House grade

All images share one treatment, applied once at processing time rather than in CSS:

- saturation 0.82
- a slight warm shift
- contrast 1.03
- longest edge at most 1600px, JPEG quality 82

## Replacing with commissioned photography

1. Shoot at least 2400px on the long edge; natural light, corrected verticals, no virtual staging presented as fact.
2. Apply the house grade above.
3. Upload to R2 under `media/properties/<key>-<n>.jpg` and set `NEXT_PUBLIC_MEDIA_BASE_URL`.
4. Update the alt text in `src/data/media.ts` so it describes the actual photograph, and remove the stand-in entries from `src/data/credits.ts`.
