import Link from "next/link";
import type { Property } from "./types";
import { formatPrice, specLine } from "@/lib/format";

/** `row` sets the photograph beside the text, for short lists that should not take over the page. */
export function PropertyCard({ property: p, priority = false, layout = "stack" }: { property: Property; priority?: boolean; layout?: "stack" | "row" }) {
  const photo = p.photos[0];
  const row = layout === "row";
  return (
    <article className="group relative">
      <Link href={`/properties/${p.slug}/`} className={`focus-visible:outline-offset-4 ${row ? "flex bg-paper" : "block"}`}>
        <div className={`photo-frame relative ${row ? "w-28 shrink-0 sm:w-44" : "aspect-[4/3]"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt={photo.alt} loading={priority ? "eager" : "lazy"} decoding="async" className={row ? "absolute inset-0" : ""} />
          {!row && (
            <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
              {p.sponsored && <span className="tag tag-solid">Sponsored</span>}
              {p.has3D && <span className="tag tag-solid">3D</span>}
            </div>
          )}
        </div>
        <div className={row ? "min-w-0 flex-1 px-4 py-3" : "pt-2.5"}>
          <p className="figure text-[1rem] font-medium">{formatPrice(p)}</p>
          <h3 className="heading-s mt-0.5">{p.title}</h3>
          <p className="text-[0.875rem] leading-snug body-muted">{p.location.area}, {p.location.town}</p>
          <p className="figure mt-1 text-[0.8125rem] leading-snug body-muted">
            {p.category !== "commercial" && <span className="hidden sm:inline">{p.type} · </span>}
            {specLine(p)}
          </p>
        </div>
      </Link>
    </article>
  );
}
