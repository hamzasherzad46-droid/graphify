import Link from "next/link";
import type { Property } from "./types";
import { formatPrice, specLine } from "@/lib/format";

export function PropertyCard({ property: p, priority = false, size = "default" }: { property: Property; priority?: boolean; size?: "default" | "large" }) {
  const photo = p.photos[0];
  return (
    <article className="group relative">
      <Link href={`/properties/${p.slug}/`} className="block focus-visible:outline-offset-4">
        <div className={`photo-frame relative ${size === "large" ? "aspect-[4/3] md:aspect-[16/11]" : "aspect-[4/3]"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt={photo.alt} loading={priority ? "eager" : "lazy"} decoding="async" />
          <div className="absolute left-3 top-3 flex flex-wrap gap-2">
            {p.sponsored && <span className="tag tag-solid">Sponsored</span>}
            {p.has3D && <span className="tag tag-solid">3D model</span>}
          </div>
        </div>
        <div className="mt-5 flex items-start justify-between gap-6 border-t border-line pt-4">
          <div className="min-w-0">
            <p className="eyebrow text-concrete-dark">{p.type}</p>
            <h3 className="heading-s mt-2">{p.title}</h3>
            <p className="mt-1 text-[0.9375rem] body-muted">
              {p.location.area}, {p.location.town} {p.location.postcodeDistrict}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="figure text-[0.9375rem] font-medium">{formatPrice(p)}</p>
            <p className="figure mt-1 text-[0.8125rem] body-muted">{specLine(p)}</p>
          </div>
        </div>
      </Link>
    </article>
  );
}
