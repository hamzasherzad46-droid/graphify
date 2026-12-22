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
import { Tabs, type TabItem } from "@/components/Tabs";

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
  const related = relatedProperties(p);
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

  const viewingHref = `/contact/?property=${p.slug}&intent=viewing`;
  const viewingLabel = p.category === "commercial" ? "Arrange an inspection" : "Arrange a viewing";
  const osm = `https://www.openstreetmap.org/?mlat=${p.location.lat}&mlon=${p.location.lng}#map=15/${p.location.lat}/${p.location.lng}`;

  const tabs: TabItem[] = [
    {
      id: "overview",
      label: "Overview",
      content: (
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="font-display text-[1.375rem] leading-snug md:text-[1.625rem]">{p.summary}</p>
            <ul className="mt-5 grid border-t border-line sm:grid-cols-2 sm:gap-x-8">
              {p.highlights.map((h) => (
                <li key={h} className="border-b border-line py-2.5 text-[0.9375rem]">{h}</li>
              ))}
            </ul>
            <details className="group mt-5">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[0.9375rem] font-medium [&::-webkit-details-marker]:hidden">
                <span className="link-rule group-open:hidden">Read the full description</span>
                <span className="link-rule hidden group-open:inline">Hide the full description</span>
              </summary>
              <div className="mt-2 space-y-4 text-[1rem] leading-relaxed body-muted">
                {p.description.map((para) => <p key={para.slice(0, 24)}>{para}</p>)}
              </div>
            </details>
          </div>
          <aside className="lg:col-span-4 lg:col-start-9">
            <dl className="border-t border-line text-[0.9375rem]">
              {[["Marketed by", p.marketedBy], ...facts.slice(6), ["Reference", p.id]].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-line py-2.5">
                  <dt className="text-concrete-dark">{k}</dt>
                  <dd className="figure text-right">{v}</dd>
                </div>
              ))}
            </dl>
            {p.category === "homes" && (
              <Link href="/studio/" className="mt-4 flex items-center justify-between gap-4 bg-olive px-5 py-4 text-paper transition-colors hover:bg-graphite">
                <span className="font-serif text-[1.0625rem] leading-snug">Thinking of extending? See what a house could become.</span>
                <span aria-hidden>→</span>
              </Link>
            )}
            <DemoNotice className="mt-4" />
          </aside>
        </div>
      ),
    },
    { id: "plans", label: "Floor plan", content: <FloorPlans plans={p.floorPlans} /> },
    ...(p.has3D ? [{ id: "model", label: "3D model", content: <LazyViewer title={p.title} plans={p.floorPlans} variant="full" /> }] : []),
    {
      id: "location",
      label: "Location",
      content: (
        <div className="grid gap-5 md:grid-cols-12">
          <div className="md:col-span-5">
            <h2 className="display-m">{p.location.area}, {p.location.town}</h2>
            <p className="mt-1 body-muted">{p.location.region} · {p.location.postcodeDistrict}</p>
            <a href={osm} target="_blank" rel="noreferrer" className="btn btn-secondary mt-4">Open the map ↗</a>
          </div>
          <dl className="border-t border-line md:col-span-7">
            {[...nearby, ...(yesNo.length ? [["Includes", yesNo.map(([k]) => k).join(" · ")]] : [])].map(([k, v]) => (
              <div key={k} className="grid grid-cols-3 gap-4 border-b border-line py-3 text-[0.9375rem]">
                <dt className="text-concrete-dark">{k}</dt>
                <dd className="col-span-2">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ),
    },
  ];

  return (
    <article>
      <div className="container-site pt-3 md:pt-5">
        <nav aria-label="Breadcrumb" className="text-[0.8125rem] text-concrete-dark">
          <ol className="flex flex-wrap items-center gap-2">
            <li><Link href="/properties/" className="inline-flex min-h-8 items-center hover:text-graphite">Properties</Link></li>
            <li aria-hidden>/</li>
            <li><Link href={`/properties/?category=${p.category}`} className="inline-flex min-h-8 items-center hover:text-graphite">{cat.name}</Link></li>
          </ol>
        </nav>

        <header className="mt-1 flex flex-col gap-2 md:mt-2 md:flex-row md:items-end md:justify-between md:gap-8">
          <div>
            <h1 className="display-l">{p.title}</h1>
            <p className="mt-1 text-[0.9375rem] body-muted">{p.type} in {p.location.area}, {p.location.town} {p.location.postcodeDistrict}</p>
            <p className="mt-2 flex flex-wrap gap-2">
              <span className="tag">Demonstration listing</span>
              {p.sponsored && <span className="tag">Sponsored</span>}
            </p>
          </div>
          <div className="hidden shrink-0 items-end gap-6 lg:flex">
            <div className="text-right">
              <p className="text-[0.8125rem] text-concrete-dark">{priceBasisLabel(p)}</p>
              <p className="figure font-display text-[2rem] leading-tight">{formatPrice(p)}</p>
            </div>
            <Link href={`/contact/?property=${p.slug}`} className="btn btn-secondary">Ask a question</Link>
            <Link href={viewingHref} className="btn btn-primary">{viewingLabel}</Link>
          </div>
        </header>

        <div className="mt-4 md:mt-5">
          <Gallery photos={p.photos} title={p.title} />
        </div>

        <dl className="mt-3 grid grid-cols-3 border-l border-t border-line md:mt-4 lg:grid-cols-6">
          {facts.slice(0, 6).map(([k, v]) => (
            <div key={k} className="border-b border-r border-line px-3 py-2.5 md:px-4">
              <dt className="text-[0.75rem] text-concrete-dark">{k}</dt>
              <dd className="figure text-[0.875rem] leading-snug md:text-[0.9375rem]">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-4 pb-10 md:mt-6 md:pb-14">
          <Tabs label={`${p.title} details`} items={tabs} sticky />
        </div>
      </div>

      <section aria-labelledby="related" className="border-t border-line bg-parchment py-8 md:py-12">
        <div className="container-site">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="related" className="display-m">{related.sameCategory ? `More in ${cat.name}` : "Other properties"}</h2>
            <Link href={related.sameCategory ? `/properties/?category=${p.category}` : "/properties/"} className="link-rule text-[0.875rem]">View all</Link>
          </div>
          <div className="rail mt-4 md:grid-cols-3 md:gap-6">
            {related.items.map((r) => <PropertyCard key={r.id} property={r} />)}
          </div>
        </div>
      </section>

      {/* Phones and tablets: price and next step stay on screen. */}
      <div role="group" aria-label="Enquire" className="fixed inset-x-0 bottom-0 z-40 border-t border-line-strong bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="container-site flex h-(--tabbar) items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="figure truncate text-[1.0625rem] font-medium leading-tight">{formatPrice(p)}</p>
            <Link href={`/contact/?property=${p.slug}`} className="inline-flex min-h-6 items-center text-[0.8125rem] underline decoration-line-strong underline-offset-4">Ask a question</Link>
          </div>
          <Link href={viewingHref} className="btn btn-primary !min-h-11 !px-4">{viewingLabel}</Link>
        </div>
      </div>
    </article>
  );
}
