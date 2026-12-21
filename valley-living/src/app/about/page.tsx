import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Section, SectionHeader } from "@/components/Section";
import { sitePhoto } from "@/data/media";

export const metadata: Metadata = {
  title: "About",
  description: "Valley Living is a UK property technology and digital property services company: photography, 3D visualisation and a curated marketplace.",
};

export default function AboutPage() {
  const photo = sitePhoto("about.jpg", "Stone cottages above a mill pond in the Derbyshire Dales");
  return (
    <>
      <PageHeader eyebrow="About" title="Property, technology and design." lede="We are a UK company that photographs, measures, models and presents property, for buyers and tenants and for the businesses that build and manage it." />
      <div className="container-site pt-12">
        <div className="photo-frame aspect-[16/7]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt={photo.alt} />
        </div>
      </div>
      <Section labelledBy="belief">
        <div className="grid gap-12 md:grid-cols-12">
          <h2 id="belief" className="display-m md:col-span-5">Property deserves better information.</h2>
          <div className="space-y-5 text-[1.0625rem] leading-relaxed body-muted md:col-span-6 md:col-start-7">
            <p>Most people decide whether to view a property from a handful of photographs and a floor plan that may not be to scale. Businesses spend heavily on marketing that goes out of date as soon as the first unit is let.</p>
            <p>We think the answer is careful production and honest presentation: properties photographed properly, measured accurately, modelled from those measurements, and described plainly. Technology should make a property easier to understand, not harder.</p>
          </div>
        </div>
      </Section>
      <Section tone="parchment" labelledBy="disciplines">
        <SectionHeader index="01" label="Disciplines" id="disciplines" title="One team, four disciplines." />
        <div className="grid gap-px border-y border-line bg-line md:grid-cols-4">
          {[
            ["Photography", "Architectural photographers working in natural light."],
            ["Survey and drawing", "Laser measurement and consistent architectural plans."],
            ["3D and software", "Engineers who build the viewer, search and websites."],
            ["Property marketing", "Writers and account managers who keep listings current."],
          ].map(([t, d]) => (
            <div key={t} className="bg-parchment p-7">
              <p className="heading-s">{t}</p>
              <p className="mt-3 text-[0.9375rem] body-muted">{d}</p>
            </div>
          ))}
        </div>
      </Section>
      <Section labelledBy="standards">
        <SectionHeader index="02" label="Standards" id="standards" title="What we will and will not do." />
        <div className="grid gap-12 md:grid-cols-2">
          <ul className="border-t border-graphite">
            {["Show every listing with real photography of that property", "Measure before we draw, and draw before we model", "Label sponsored listings wherever they appear", "Explain why a search result matches, and where it falls short"].map((t) => (
              <li key={t} className="border-b border-line py-4 text-[1rem]">{t}</li>
            ))}
          </ul>
          <ul className="border-t border-graphite">
            {["Present virtual staging or concepts as the real property", "Generate availability, prices or specifications", "Charge commission on sales or lettings", "Rank paid placements among organic results"].map((t) => (
              <li key={t} className="border-b border-line py-4 text-[1rem] body-muted"><span className="mr-3 text-concrete">Never</span>{t.charAt(0).toLowerCase() + t.slice(1)}</li>
            ))}
          </ul>
        </div>
      </Section>
      <Section tone="olive" className="!py-20">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
          <p className="display-m max-w-xl">Working on a development or a portfolio?</p>
          <div className="flex gap-3">
            <Link href="/for-businesses/" className="btn btn-inverse">For Businesses</Link>
            <Link href="/contact/" className="btn btn-ghost-inverse">Contact</Link>
          </div>
        </div>
      </Section>
    </>
  );
}
