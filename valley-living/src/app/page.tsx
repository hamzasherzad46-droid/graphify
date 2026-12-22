import Link from "next/link";
import { categories } from "@/data/categories";
import { sitePhoto } from "@/data/media";
import { featuredProperties, propertiesInCategory, propertyBySlug } from "@/features/marketplace/repository";
import { PropertyCard } from "@/features/marketplace/PropertyCard";
import { HeroSearch } from "@/features/search/HeroSearch";
import { LazyViewer } from "@/features/viewer3d/LazyViewer";
import { Studio } from "@/features/studio/Studio";
import { DemoNotice, Section, SectionHeader } from "@/components/Section";
import { Tabs } from "@/components/Tabs";
import { CORPORATE_SERVICES } from "@/features/enquiries/services";

const hero = sitePhoto("hero.jpg", "Georgian brick terrace with iron railings and fanlit doorways");

const why = [
  ["Measured, not estimated", "Every listing has a measured plan, and the 3D model is built from it."],
  ["Photographed properly", "Natural light, straight verticals and no virtual staging passed off as fact."],
  ["Honest search", "See what matches, what doesn’t, and which listings are sponsored."],
  ["One monthly fee", "Photography, 3D, website and hosting for businesses, with no commission."],
];

export default function HomePage() {
  const demo3d = propertyBySlug("clerkenwell-close-london")!;

  return (
    <>
      {/* Hero and search */}
      <section aria-labelledby="hero-title" className="bg-olive text-paper">
        <div className="grid lg:min-h-[min(calc(100svh-var(--header)-8.5rem),620px)] lg:grid-cols-12">
          <div className="relative aspect-[2/1] overflow-hidden bg-parchment-deep lg:order-2 lg:col-span-7 lg:aspect-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={hero.src} alt={hero.alt} className="absolute inset-0 h-full w-full object-cover" fetchPriority="high" />
          </div>
          <div className="min-w-0 px-[clamp(1.25rem,4vw,3.5rem)] pb-5 pt-6 lg:order-1 lg:col-span-5 lg:flex lg:flex-col lg:justify-center lg:py-10 lg:pl-[calc(max(0px,(100vw-88rem)/2)+clamp(1.25rem,4vw,3.5rem))]">
            <h1 id="hero-title" className="display-xl text-balance">A better way to experience property.</h1>
            <p className="mb-7 mt-5 hidden max-w-md text-[1.0625rem] leading-relaxed text-paper/80 lg:block">
              Homes, apartments, student and commercial property across the UK. Describe what you need, then walk through it in 3D.
            </p>
            <div className="mt-5 lg:mt-0">
              <HeroSearch />
            </div>
          </div>
        </div>
      </section>

      {/* Categories: one tap into the marketplace */}
      <nav aria-label="Property categories" className="border-b border-line bg-parchment">
        <ul className="container-site grid grid-cols-2 gap-2 py-3 md:gap-3 lg:grid-cols-4 lg:py-5">
          {categories.map((c) => (
            <li key={c.id}>
              <Link href={`/properties/?category=${c.id}`} className="group flex h-full items-stretch bg-paper">
                <div className="photo-frame relative w-14 shrink-0 sm:w-24">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.image.src} alt="" className="absolute inset-0" />
                </div>
                <div className="flex min-h-[4.25rem] min-w-0 flex-1 flex-col justify-center px-2.5 py-2 lg:min-h-[5.5rem] lg:px-5">
                  <span className="font-serif text-[1rem] leading-snug sm:text-[1.1875rem]">{c.name}</span>
                  <span className="figure text-[0.8125rem] body-muted">{listingCount(propertiesInCategory(c.id).length)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Featured */}
      <Section labelledBy="featured-title">
        <SectionHeader
          label="Featured"
          id="featured-title"
          title="Recently photographed."
          action={<Link href="/properties/" className="link-rule text-[0.9375rem]">View all properties →</Link>}
        />
        <div className="rail md:grid-cols-2 md:gap-6 lg:grid-cols-4">
          {featuredProperties().map((p) => <PropertyCard key={p.id} property={p} />)}
        </div>
        <DemoNotice className="mt-5" />
      </Section>

      {/* 3D viewer and transformation studio, one at a time */}
      <Section tone="parchment" labelledBy="try-title" className="[&_[role=tabpanel]]:!pt-4 [&_.sticky]:bg-parchment">
        <SectionHeader label="Try it" id="try-title" title="Walk through it. Then change it." />
        <Tabs
          label="Interactive tools"
          items={[
            {
              id: "walk-through",
              label: "3D walkthrough",
              content: <LazyViewer title={`${demo3d.title}, ${demo3d.location.area}`} plans={demo3d.floorPlans} moreHref="/experience/" />,
            },
            { id: "transform", label: "Transformation studio", content: <Studio variant="preview" /> },
          ]}
        />
      </Section>

      {/* Businesses */}
      <Section tone="olive" labelledBy="business-title">
        <div className="grid gap-6 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-5">
            <p className="eyebrow text-paper/70">For businesses</p>
            <h2 id="business-title" className="display-l mt-3">Your portfolio, on your own website.</h2>
            <p className="lede mt-3">We photograph, model and publish every property under your brand. One monthly agreement, no commission on sales or lettings.</p>
            <div className="mt-6 hidden gap-3 lg:flex">
              <BusinessActions />
            </div>
          </div>
          <ul className="grid grid-cols-2 gap-x-5 border-t border-line-inverse text-[0.875rem] lg:col-span-7 lg:gap-x-10 lg:text-[0.9375rem]">
            {CORPORATE_SERVICES.map((s) => (
              <li key={s} className="flex min-h-11 items-center border-b border-line-inverse py-2 leading-snug">{s}</li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-3 lg:hidden">
            <BusinessActions />
          </div>
        </div>
      </Section>

      {/* Why Valley Living */}
      <Section labelledBy="why-title">
        <SectionHeader label="Why Valley Living" id="why-title" title="Fewer listings. Better information." />
        <ul className="rail md:grid-cols-2 md:gap-6 lg:grid-cols-4">
          {why.map(([t, d]) => (
            <li key={t} className="border border-line p-4 md:border-0 md:border-t md:border-line-strong md:px-0">
              <h3 className="heading-s">{t}</h3>
              <p className="mt-1.5 text-[0.9375rem] leading-normal body-muted">{d}</p>
            </li>
          ))}
        </ul>
      </Section>

      {/* Contact */}
      <section aria-labelledby="contact-title" className="bg-parchment py-7 md:py-9">
        <div className="container-site flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="contact-title" className="display-m">A question about a property?</h2>
          <Link href="/contact/" className="btn btn-primary">Contact us</Link>
        </div>
      </section>
    </>
  );
}

function listingCount(n: number) {
  return `${n} ${n === 1 ? "listing" : "listings"}`;
}

function BusinessActions() {
  return (
    <>
      <Link href="/for-businesses/#proposal" className="btn btn-inverse !px-4">Get a proposal</Link>
      <Link href="/for-businesses/" className="btn btn-ghost-inverse !px-4">How it works</Link>
    </>
  );
}
