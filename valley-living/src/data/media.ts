import type { Photo } from "@/features/marketplace/types";
import { mediaUrl } from "@/lib/media";
import { credits } from "./credits";

/** Builds the photo set for a listing from `media/properties/<key>-<n>.jpg`. */
function set(key: string, alts: string[]): Photo[] {
  return alts.map((alt, i) => {
    const file = `media/properties/${key}-${i + 1}.jpg`;
    const c = credits[file];
    return { src: mediaUrl(file), alt, credit: c?.line, creditUrl: c?.url };
  });
}

export function sitePhoto(file: string, alt: string): Photo {
  const path = `media/site/${file}`;
  const c = credits[path];
  return { src: mediaUrl(path), alt, credit: c?.line, creditUrl: c?.url };
}

export const photos = {
  newington: set("newington", ["Victorian stone villas on a tree-lined street", "Studio with a sofa, oak floor and chest of drawers", "Living area with a sofa and herringbone floor"]),
  stokeBishop: set("stokebishop", ["Pair of painted brick houses with sash windows", "Kitchen with marble worktops and an island", "Living room in natural light with a leather sofa"]),
  clerkenwell: set("clerkenwell", ["Victorian brick warehouse on a dock basin", "Living space with an oak floor and a yellow armchair", "Bedroom with an upholstered headboard and city views"]),
  leedsOffice: set("leedsoffice", ["Glazed office building on a waterfront", "Office corridor with glazed meeting rooms", "Red-brick office building with a glazed entrance"]),
};
