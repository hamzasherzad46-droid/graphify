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
  halcyon: set("halcyon", ["Victorian stone warehouse with arched windows", "Bright studio room with a sofa, desk and bookshelves", "Communal study space with a long table and steel-framed windows"]),
  newington: set("newington", ["Victorian stone villas on a tree-lined street", "Studio with a sofa, oak floor and chest of drawers", "Living area with a sofa and herringbone floor"]),
  hydePark: set("hydepark", ["Red-brick Victorian terraced houses", "Kitchen and dining room with tall windows", "Double bedroom with an armchair by the window"]),
  stokeBishop: set("stokebishop", ["Pair of painted brick houses with sash windows", "Kitchen with marble worktops and an island", "Living room in natural light with a leather sofa"]),
  harrogate: set("harrogate", ["Detached Georgian brick house with a stone doorcase", "Living room with tall windows and an oak floor", "Dining room with green velvet chairs"]),
  bath: set("bath", ["Georgian stone terrace behind a formal garden", "Drawing room with tall sash windows", "Bedroom with tall windows and an upholstered bench"]),
  cheltenham: set("cheltenham", ["Open-plan living room with the kitchen beyond", "Kitchen with painted cabinets and a range cooker"]),
  clerkenwell: set("clerkenwell", ["Victorian brick warehouse on a dock basin", "Living space with an oak floor and a yellow armchair", "Bedroom with an upholstered headboard and city views"]),
  lauriston: set("lauriston", ["Modern apartment building with a top-floor penthouse", "Living room with wide windows", "Apartment building seen across the water"]),
  spinningfields: set("spinningfields", ["Contemporary apartment buildings on a city street", "Fitted kitchen with an island", "Stair with oak treads and a steel balustrade"]),
  leedsOffice: set("leedsoffice", ["Glazed office building on a waterfront", "Office corridor with glazed meeting rooms", "Red-brick office building with a glazed entrance"]),
  milsom: set("milsom", ["Classical commercial building with ground-floor shopfronts", "Stucco commercial building on a city street"]),
  trafford: set("trafford", ["Warehouse interior with high racking", "Warehouse aisle with racking and LED lighting"]),
};
