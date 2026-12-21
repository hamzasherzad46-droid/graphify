import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { allProperties, propertyBySlug, relatedProperties } from "@/features/marketplace/repository";
import { Gallery } from "@/features/marketplace/Gallery";
import { PropertyCard } from "@/features/marketplace/PropertyCard";
import { FloorPlans } from "@/features/marketplace/FloorPlans";
import { LazyViewer } from "@/features/viewer3d/LazyViewer";
import { categoryById } from "@/data/categories";
import { formatArea, formatPrice, priceBasisLabel } from "@/lib/format";
import { DemoNotice } from "@/components/Section";

export function generateStaticParams() {
  return allProperties().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = propertyBySlug((await params).slug);
  if (!p) return {};
  return { title: `${p.title}, ${p.location.town}`, description: p.summary };
}

export default async function PropertyPage({ params }: { params: Promise<{ slug: string }> }) {
  const p = propertyBySlug((await params).slug);
  if (!p) notFound();
  const cat = categoryById(p.category)!;
  const residential = p.category !== "commercial";

  const facts: [string, string][] = [
    ...(residential
      ? ([
          [p.category === "academic" && p.bedrooms === 1 ? "Layout" : "Bedrooms", p.category === "academic" && p.bedrooms === 1 ? "Studio" : String(p.bedrooms)],
          ["Bathrooms", String(p.bathrooms)],
          ...(p.receptions ? [["Receptions", String(p.receptions)] as [string, string]] : []),
        ] as [string, string][])
      : []),
    ["Internal area", formatArea(p.areaSqFt)],
    ["Tenure", p.tenure === "sale" ? "For sale" : p.category === "commercial" ? "To let, new lease" : "To rent"],
    ...(p.epc ? [["EPC rating", p.epc] as [string, string]] : []),
    ...(p.councilTax ? [["Council tax", p.councilTax] as [string, string]] : []),
    ...(p.availableFrom ? [["Available", p.availableFrom] as [string, string]] : []),
  ];

  const nearby: [string, string][] = [
    ["Nearest station", `${p.nearby.station.name}, ${p.nearby.station.miles} miles`],
    ...(p.nearby.university ? [["University", `${p.nearby.university.name}, ${p.nearby.university.miles} miles`] as [string, string]] : []),
    ...(p.nearby.schools ? [["Schools", `${p.nearby.schools.goodOrOutstandingWithin1Mile} rated Good or Outstanding within a mile`] as [string, string]] : []),
  ];

  const yesNo = Object.entries({
    Garden: p.features.garden,
    "Off-street parking": p.features.parking,
    Garage: p.features.garage,
    "Outdoor space": p.features.outdoorSpace,
    Lift: p.features.lift,
    Furnished: p.features.furnished,
    "Bills included": p.features.billsIncluded,
    Concierge: p.features.concierge,
  }).filter(([, v]) => v);

  return (
    <article>
      <div className="container-site pt-8 md:pt-10">
        <nav aria-label="Breadcrumb" className="text-[0.8125rem] text-concrete-dark">
          <ol className="flex flex-wrap gap-2">
            <li><Link href="/properties/" className="hover:text-graphite">Properties</Link></li>
            <li aria-hidden>/</li>
            <li><Link href={`/properties/?category=${p.category}`} className="hover:text-graphite">{cat.name}</Link></li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-graphite">{p.title}</li>
          </ol>
        </nav>

        <header className="mt-8 grid gap-6 border-b border-line pb-10 md:grid-cols-12 md:items-end">
          <div className="md:col-span-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="eyebrow text-concrete-dark">{p.type}</span>
              {p.sponsored && <span className="tag">Sponsored</span>}
              <span className="tag">Demonstration listing</span>
            </div>
            <h1 className="display-l mt-4">{p.title}</h1>
            <p className="mt-3 text-[1.0625rem] body-muted">{p.location.area}, {p.location.town} {p.location.postcodeDistrict}</p>
          </div>
          <div className="md:col-span-4 md:text-right">
            <p className="eyebrow text-concrete-dark">{priceBasisLabel(p)}</p>
            <p className="figure mt-2 font-display text-[2.25rem] leading-none">{formatPrice(p)}</p>
          </div>
        </header>

        <div className="mt-8">
          <Gallery photos={p.photos} title={p.title} />
        </div>

        <dl className="mt-10 grid grid-cols-2 border-l border-t border-line sm:grid-cols-3 lg:grid-cols-6">
          {facts.slice(0, 6).map(([k, v]) => (
            <div key={k} className="border-b border-r border-line p-4 md:p-5">
              <dt className="label">{k}</dt>
              <dd className="figure mt-2 text-[0.9375rem]">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="container-site grid gap-14 py-16 md:py-20 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="font-display text-[1.75rem] leading-snug md:text-[2rem]">{p.summary}</p>
          <div className="mt-8 space-y-5 text-[1.0313rem] leading-relaxed body-muted">
            {p.description.map((para) => <p key={para.slice(0, 24)}>{para}</p>)}
          </div>
          <h2 className="label mt-12">Key points</h2>
          <ul className="mt-4 grid gap-x-8 border-t border-line sm:grid-cols-2">
            {p.highlights.map((h) => (
              <li key={h} className="border-b border-line py-3 text-[0.9375rem]">{h}</li>
            ))}
          </ul>
          {facts.length > 6 && (
            <dl className="mt-8 grid gap-x-8 sm:grid-cols-2">
              {facts.slice(6).map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-line py-3 text-[0.9375rem]">
                  <dt className="text-concrete-dark">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <aside className="lg:col-span-4 lg:col-start-9">
          <div className="border border-line-strong p-6 lg:sticky lg:top-24">
            <p className="eyebrow text-concrete-dark">Marketed by</p>
            <p className="mt-2 text-[0.9375rem]">{p.marketedBy}</p>
            <div className="mt-6 grid gap-3">
              <Link href={`/contact/?property=${p.slug}&intent=viewing`} className="btn btn-primary">{p.category === "commercial" ? "Arrange an inspection" : "Arrange a viewing"}</Link>
              <Link href={`/contact/?property=${p.slug}`} className="btn btn-secondary">Ask a question</Link>
              {p.has3D && <a href="#model" className="btn btn-secondary">Explore in 3D</a>}
            </div>
            <p className="figure mt-6 border-t border-line pt-4 text-[0.75rem] text-concrete-dark">Reference {p.id}</p>
            <DemoNotice className="mt-3" />
          </div>
        </aside>
      </div>

      <section aria-labelledby="plans" className="bg-parchment py-16 md:py-24">
        <div className="container-site">
          <div className="flex items-center gap-4 border-t border-line-strong pt-4">
            <span className="eyebrow">Floor plans</span>
          </div>
          <h2 id="plans" className="display-m mt-6">Measured plans</h2>
          <div className="mt-10">
            <FloorPlans plans={p.floorPlans} />
          </div>
        </div>
      </section>

      <section id="model" aria-labelledby="model-title" className="py-16 md:py-24">
        <div className="container-site">
          <div className="flex items-center gap-4 border-t border-line-strong pt-4">
            <span className="eyebrow">Interactive 3D</span>
          </div>
          <h2 id="model-title" className="display-m mt-6">{p.has3D ? "Explore the model" : "3D model"}</h2>
          <div className="mt-10">
            {p.has3D ? (
              <LazyViewer title={p.title} plans={p.floorPlans} variant="full" />
            ) : (
              <p className="max-w-xl border-l-2 border-line-strong pl-5 text-[0.9375rem] body-muted">
                A 3D model has not been produced for this property yet. The measured floor plan above is available in full.
              </p>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="location-title" className="border-t border-line py-16 md:py-24">
        <div className="container-site grid gap-12 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="flex items-center gap-4 border-t border-line-strong pt-4">
              <span className="eyebrow">Location</span>
            </div>
            <h2 id="location-title" className="display-m mt-6">{p.location.area}, {p.location.town}</h2>
            <p className="mt-3 body-muted">{p.location.region} · {p.location.postcodeDistrict}</p>
            <a href={`https://www.openstreetmap.org/?mlat=${p.location.lat}&mlon=${p.location.lng}#map=15/${p.location.lat}/${p.location.lng}`} target="_blank" rel="noreferrer" className="link-rule mt-6 inline-block text-[0.9375rem]">
              View the area on OpenStreetMap ↗
            </a>
          </div>
          <dl className="md:col-span-7">
            {nearby.map(([k, v]) => (
              <div key={k} className="grid grid-cols-3 gap-4 border-b border-line py-4 text-[0.9375rem]">
                <dt className="text-concrete-dark">{k}</dt>
                <dd className="col-span-2">{v}</dd>
              </div>
            ))}
            {yesNo.length > 0 && (
              <div className="grid grid-cols-3 gap-4 border-b border-line py-4 text-[0.9375rem]">
                <dt className="text-concrete-dark">Includes</dt>
                <dd className="col-span-2">{yesNo.map(([k]) => k).join(" · ")}</dd>
              </div>
            )}
          </dl>
        </div>
      </section>

      {p.category === "homes" && (
        <section className="bg-olive py-14 text-paper">
          <div className="container-site flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <p className="font-display text-[1.75rem] leading-tight">Thinking about an extension or a loft conversion?</p>
            <Link href="/studio/" className="btn btn-inverse">Open the transformation studio</Link>
          </div>
        </section>
      )}

      <section aria-labelledby="related" className="py-16 md:py-24">
        <div className="container-site">
          <div className="flex items-baseline justify-between border-t border-line-strong pt-4">
            <h2 id="related" className="eyebrow">More in {cat.name}</h2>
            <Link href={`/properties/?category=${p.category}`} className="link-rule text-[0.875rem]">View all</Link>
          </div>
          <div className="mt-10 grid gap-x-8 gap-y-14 md:grid-cols-3">
            {relatedProperties(p).map((r) => <PropertyCard key={r.id} property={r} />)}
          </div>
        </div>
      </section>
    </article>
  );
}
