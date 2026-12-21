import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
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
        lede="Explore what could be added to a typical Edwardian semi-detached house. Drag the divider to compare the existing building with your proposal."
      />
      <div className="container-site py-12 pb-20">
        <Studio initial={["kitchen", "loft", "windows"]} />
      </div>
      <section className="border-t border-line bg-parchment py-16 md:py-24">
        <div className="container-site grid gap-12 md:grid-cols-12">
          <h2 className="display-m md:col-span-5">From concept to a real project.</h2>
          <ol className="grid gap-8 md:col-span-7 sm:grid-cols-2">
            {[
              ["A conversation, not a commitment", "Use the studio to decide what you want to explore before paying for professional advice."],
              ["Appoint an architect", "A registered architect can test what is achievable on your plot, and in your street."],
              ["Survey and structure", "A measured survey and a structural engineer establish what the existing building can carry."],
              ["Consents", "Planning permission, permitted development, listed building consent and Building Regulations depend on the property and its location."],
            ].map(([t, d], i) => (
              <li key={t} className="border-t border-line-strong pt-4">
                <p className="figure eyebrow text-concrete-dark">0{i + 1}</p>
                <p className="heading-s mt-3">{t}</p>
                <p className="mt-2 text-[0.9375rem] body-muted">{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
