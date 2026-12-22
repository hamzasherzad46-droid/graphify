import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Section } from "@/components/Section";
import { sitePhoto } from "@/data/media";

export const metadata: Metadata = {
  title: "About",
  description: "Valley Living is a UK property technology and digital property services company: photography, 3D visualisation and a curated marketplace.",
};

export default function AboutPage() {
  const photo = sitePhoto("about.jpg", "Stone cottages above a mill pond in the Derbyshire Dales");
  return (
    <>
      <PageHeader eyebrow="About" title="Property, technology and design." lede="We photograph, measure, model and present property, for the people looking and the businesses that build and manage it." />
      <Section labelledBy="belief" className="!pt-5 md:!pt-8">
        <div className="grid gap-5 md:grid-cols-12 md:items-center md:gap-10">
          <div className="photo-frame aspect-[2/1] md:col-span-6 md:aspect-[3/2]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.src} alt={photo.alt} />
          </div>
          <div className="md:col-span-6">
            <h2 id="belief" className="display-l">Property deserves better information.</h2>
            <p className="mt-3 text-[1rem] leading-relaxed body-muted">Most people decide whether to view a place from a handful of photographs and a plan that may not be to scale. We photograph it properly, measure it accurately, model it from those measurements and describe it plainly.</p>
          </div>
        </div>
      </Section>
      <Section tone="parchment" labelledBy="disciplines">
        <h2 id="disciplines" className="display-m">One team, four disciplines</h2>
        <ul className="rail mt-4 md:grid-cols-2 md:gap-6 lg:grid-cols-4">
          {[
            ["Photography", "Architectural photographers working in natural light."],
            ["Survey and drawing", "Laser measurement and consistent architectural plans."],
            ["3D and software", "Engineers who build the viewer, search and websites."],
            ["Property marketing", "Writers and account managers who keep listings current."],
          ].map(([t, d]) => (
            <li key={t} className="border border-line-strong p-4 md:border-0 md:border-t md:px-0">
              <p className="heading-s">{t}</p>
              <p className="mt-1 text-[0.9375rem] leading-normal body-muted">{d}</p>
            </li>
          ))}
        </ul>
      </Section>
      <Section labelledBy="standards">
        <h2 id="standards" className="display-m">Our standards</h2>
        <div className="mt-4 grid gap-x-10 gap-y-6 md:grid-cols-2">
          {[
            ["We will", ["Photograph the property that is for sale or to let", "Measure before we draw, and draw before we model", "Label sponsored listings wherever they appear", "Say where a search result falls short"]],
            ["We will never", ["Present virtual staging or concepts as real", "Make up availability, prices or specifications", "Charge commission on sales or lettings", "Rank paid placements among organic results"]],
          ].map(([t, list]) => (
            <div key={t as string}>
              <h3 className="font-medium">{t}</h3>
              <ul className="mt-1.5 border-t border-line-strong">
                {(list as string[]).map((x) => <li key={x} className="border-b border-line py-2.5 text-[0.9375rem] leading-snug">{x}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </Section>
      <section className="bg-olive py-7 text-paper md:py-9">
        <div className="container-site flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="display-m">Working on a development or a portfolio?</p>
          <Link href="/for-businesses/" className="btn btn-inverse">For businesses</Link>
        </div>
      </section>
    </>
  );
}
