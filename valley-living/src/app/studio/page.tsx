import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { Section } from "@/components/Section";
import { Studio } from "@/features/studio/Studio";

export const metadata: Metadata = {
  title: "Transformation studio",
  description: "Visualise extensions, conservatories, garages, loft conversions, renovations and window changes as conceptual before-and-after drawings.",
};

export default function StudioPage() {
  return (
    <>
      <PageHeader
        eyebrow="Transformation studio"
        title="Before, and after."
        lede="Add an extension, loft or conservatory to a typical Edwardian semi, then drag the divider to compare."
      />
      <div className="container-site pb-10 pt-4 md:pb-12 md:pt-6">
        <Studio initial={["kitchen", "loft", "windows"]} />
      </div>
      <Section tone="parchment" labelledBy="next-title" className="!py-8 md:!py-10">
        <h2 id="next-title" className="display-m">Taking it further</h2>
        <ol className="rail mt-4 md:grid-cols-2 md:gap-6 lg:grid-cols-4">
          {[
            ["Decide what to explore", "Use the studio before paying for professional advice."],
            ["Appoint an architect", "They can test what is achievable on your plot and street."],
            ["Survey the structure", "A measured survey and an engineer show what the house can carry."],
            ["Check consents", "Planning and Building Regulations depend on the property and its location."],
          ].map(([t, d], i) => (
            <li key={t} className="border border-line-strong p-4 md:border-0 md:border-t md:px-0">
              <p className="heading-s">{i + 1}. {t}</p>
              <p className="mt-1 text-[0.9375rem] leading-normal body-muted">{d}</p>
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}
