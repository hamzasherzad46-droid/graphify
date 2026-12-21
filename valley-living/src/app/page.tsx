import Link from "next/link";
import { categories } from "@/data/categories";
import { sitePhoto } from "@/data/media";
import { featuredProperties, knownTowns, propertiesInCategory, propertyBySlug } from "@/features/marketplace/repository";
import { PropertyCard } from "@/features/marketplace/PropertyCard";
import { SearchPanel } from "@/features/search/SearchPanel";
import { LazyViewer } from "@/features/viewer3d/LazyViewer";
import { Studio } from "@/features/studio/Studio";
import { DemoNotice, Section, SectionHeader } from "@/components/Section";
import { CORPORATE_SERVICES } from "@/features/enquiries/services";

const hero = sitePhoto("hero.jpg", "Georgian brick terrace with iron railings and fanlit doorways");

export default function HomePage() {
  const featured = featuredProperties();
  const demo3d = propertyBySlug("clerkenwell-close-london")!;

  return (
    <>
      {/* 2 — Hero */}
      <section aria-labelledby="hero-title" className="bg-olive text-paper">
        <div className="grid lg:min-h-[min(calc(100svh-4.5rem),860px)] lg:grid-cols-12">
          <div className="relative order-1 aspect-[4/3] overflow-hidden bg-parchment-deep sm:aspect-[16/10] lg:order-2 lg:col-span-7 lg:aspect-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={hero.src} alt={hero.alt} className="absolute inset-0 h-full w-full object-cover" fetchPriority="high" />
          </div>
          <div className="order-2 flex flex-col justify-between gap-14 px-[clamp(1.25rem,4vw,3.5rem)] pb-14 pt-12 lg:order-1 lg:col-span-5 lg:pb-16 lg:pt-16">
            <p className="eyebrow text-paper/65">Property · Technology · Design</p>
            <div>
              <h1 id="hero-title" className="display-xl text-balance">A better way to experience property.</h1>
              <p className="mt-8 max-w-md text-[1.0625rem] leading-relaxed text-paper/78">
                Architectural photography, interactive 3D models and a curated marketplace of homes, apartments, student and commercial property across the United Kingdom.
              </p>
              <div className="mt-10 flex flex-wrap gap-3">
                <a href="#search" className="btn btn-inverse">Search properties</a>
                <Link href="/for-businesses/" className="btn btn-ghost-inverse">For businesses</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 — Search */}
      <section id="search" aria-label="Property search" className="scroll-mt-24 border-b border-line bg-parchment py-12 md:py-16">
        <div className="container-site">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
            <h2 className="display-m">Find a property.</h2>
            <p className="text-[0.9375rem] body-muted">Describe it in your own words, or use filters.</p>
          </div>
          <div className="border border-line-strong bg-paper">
            <SearchPanel towns={knownTowns()} />
          </div>
          <DemoNotice className="mt-4" />
        </div>
      </section>

      {/* 4 — Categories */}
      <Section labelledBy="categories-title">
        <SectionHeader
          index="01"
          label="The marketplace"
          id="categories-title"
          title="Four collections, chosen with care."
          lede="We list fewer properties than a portal, and photograph, measure and model every one of them ourselves."
        />
        <div className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((c, i) => {
            const count = propertiesInCategory(c.id).length;
            return (
              <Link key={c.id} href={`/properties/?category=${c.id}`} className="group flex flex-col bg-paper">
                <div className="photo-frame aspect-[4/5]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.image.src} alt={c.image.alt} loading="lazy" />
                </div>
                <div className="flex flex-1 flex-col p-6">
                  <div className="flex items-baseline justify-between">
                    <span className="eyebrow figure text-concrete-dark">0{i + 1}</span>
                    <span className="figure text-[0.8125rem] text-concrete-dark">{count} listings</span>
                  </div>
                  <h3 className="display-m mt-4">{c.name}</h3>
                  <p className="mt-3 text-[0.9375rem] body-muted">{c.strapline}</p>
                  <ul className="mt-5 space-y-1 border-t border-line pt-4 text-[0.8125rem] text-graphite/75">
                    {c.types.map((t) => <li key={t}>{t}</li>)}
                  </ul>
                  <span className="mt-6 inline-flex items-center gap-2 text-[0.875rem]">
                    <span className="link-rule">View {c.name.toLowerCase()}</span>
                    <span aria-hidden>→</span>
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </Section>

      {/* 5 — Featured */}
      <Section tone="parchment" labelledBy="featured-title">
        <SectionHeader
          index="02"
          label="Featured properties"
          id="featured-title"
          title="Recently photographed."
          action={<Link href="/properties/" className="btn btn-secondary">View all properties</Link>}
        />
        <div className="grid gap-x-8 gap-y-14 md:grid-cols-2 lg:grid-cols-12">
          <div className="md:col-span-2 lg:col-span-7">
            <PropertyCard property={featured[0]} size="large" />
          </div>
          <div className="grid gap-14 lg:col-span-5">
            <PropertyCard property={featured[1]} />
          </div>
          {featured.slice(2).map((p) => (
            <div key={p.id} className="lg:col-span-6">
              <PropertyCard property={p} />
            </div>
          ))}
        </div>
        <DemoNotice className="mt-12" />
      </Section>

      {/* 6 — 3D experience */}
      <Section labelledBy="viewer-title">
        <SectionHeader
          index="03"
          label="Interactive 3D"
          id="viewer-title"
          title="Walk through before you visit."
          lede="Each model is built from the measured floor plan. Stand in any room, move the furniture, try another layout or change the finishes."
          action={<Link href="/experience/" className="link-rule text-[0.9375rem]">Open the full viewer →</Link>}
        />
        <LazyViewer title={`${demo3d.title}, ${demo3d.location.area}`} plans={demo3d.floorPlans} />
      </Section>

      {/* 7 — Transformation studio */}
      <Section tone="parchment" labelledBy="studio-title">
        <SectionHeader
          index="04"
          label="Transformation studio"
          id="studio-title"
          title="See what a house could become."
          lede="Compare the existing house with a kitchen extension, a loft conversion or a new side wing, drawn to scale. These are concepts to discuss with an architect, not approved plans."
          action={<Link href="/studio/" className="link-rule text-[0.9375rem]">Open the studio →</Link>}
        />
        <Studio variant="preview" />
      </Section>

      {/* 8 — Corporate services */}
      <Section tone="olive" labelledBy="business-title">
        <SectionHeader
          inverse
          index="05"
          label="For businesses"
          id="business-title"
          title="Your portfolio, presented on your own website."
          lede="For developers, landlords, student accommodation operators and commercial property companies. We photograph, model and publish every property on a website branded as yours, and keep it current under one monthly agreement."
        />
        <div className="grid gap-12 lg:grid-cols-12">
          <ul className="grid gap-x-10 border-t border-line-inverse sm:grid-cols-2 lg:col-span-8">
            {CORPORATE_SERVICES.map((s, i) => (
              <li key={s} className="flex items-baseline gap-4 border-b border-line-inverse py-4">
                <span className="figure w-6 text-[0.75rem] text-paper/50">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-[1rem]">{s}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col justify-between gap-10 lg:col-span-4">
            <div className="border-l border-line-inverse pl-6">
              <p className="font-display text-[2rem] leading-tight">No commission on sales or lettings.</p>
              <p className="mt-4 text-[0.9375rem] text-paper/75">A fixed monthly service fee covers production, hosting and updates. Your enquiries come to you.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/for-businesses/#proposal" className="btn btn-inverse">Request a proposal</Link>
              <Link href="/for-businesses/" className="btn btn-ghost-inverse">How it works</Link>
            </div>
          </div>
        </div>
      </Section>

      {/* 9 — Why Valley Living */}
      <Section labelledBy="why-title">
        <SectionHeader index="06" label="Why Valley Living" id="why-title" title="Fewer listings. Better information." />
        <div className="grid gap-px border-y border-line bg-line md:grid-cols-2 lg:grid-cols-4">
          {[
            ["Measured, not estimated", "Every listing has a measured floor plan. The same drawing generates the 3D model, so the rooms you explore are the rooms that exist."],
            ["Photographed by our team", "Architectural photographers shoot every property in natural light, without wide-angle distortion or virtual staging presented as fact."],
            ["Honest search", "Describe what you need in your own words. We show what matches, what does not, and label every sponsored listing."],
            ["One partner for businesses", "Photography, 3D, website, hosting and reporting under a single monthly agreement, with no commission."],
          ].map(([t, d], i) => (
            <div key={t} className="bg-paper p-7 md:p-8">
              <p className="figure font-display text-[2.75rem] leading-none text-concrete">{i + 1}</p>
              <h3 className="heading-s mt-8">{t}</h3>
              <p className="mt-3 text-[0.9375rem] body-muted">{d}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* 10 — Contact */}
      <Section tone="parchment" labelledBy="contact-title" className="!py-20 md:!py-24">
        <div className="grid gap-10 md:grid-cols-12 md:items-end">
          <div className="md:col-span-7">
            <p className="eyebrow text-concrete-dark">Contact</p>
            <h2 id="contact-title" className="display-l mt-5">Speak to us about a property, or a portfolio.</h2>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row md:col-span-5 md:justify-end">
            <Link href="/contact/" className="btn btn-primary">Contact us</Link>
            <Link href="/for-businesses/#proposal" className="btn btn-secondary">Request a proposal</Link>
          </div>
        </div>
      </Section>
    </>
  );
}
