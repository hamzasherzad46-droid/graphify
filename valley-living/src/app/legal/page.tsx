import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";

export const metadata: Metadata = { title: "Legal notices" };

const sections = [
  {
    id: "visualisations",
    title: "Visualisation notice",
    body: [
      "3D models are generated from measured floor plans. Furniture, finishes and layouts shown in a model are illustrative and do not form part of any property.",
      "The transformation studio produces conceptual visualisations only. They are not approved architectural or structural plans, and do not indicate that planning permission, listed building consent or Building Regulations approval would be granted for any property. The consent routes shown are general guidance for England and do not apply to every property; listed buildings, conservation areas and properties with restrictive covenants or removed permitted development rights are treated differently.",
    ],
  },
  {
    id: "listings",
    title: "Listings",
    body: [
      "Every listing on this site is demonstration data. The streets and towns are real; the buildings, prices, specifications and marketing agents are illustrative. No property shown is available to buy, rent or view.",
      "Sponsored listings are paid placements by the marketing agent. They are labelled wherever they appear and are never ranked among organic search results.",
    ],
  },
  {
    id: "privacy",
    title: "Privacy",
    body: [
      "Enquiry forms collect the details you enter in order to reply to you. When this site is connected to its database, enquiries are stored securely and are not shared with third parties. In demonstration mode, enquiries are saved in your own browser only and are not sent.",
      "This site does not use advertising or tracking cookies.",
    ],
  },
  {
    id: "terms",
    title: "Terms of use",
    body: [
      "Content on this site is provided for information. Measurements and areas are approximate and for guidance only. Photography is credited on the photography credits page and remains the work of its authors under the licences stated there.",
    ],
  },
];

export default function LegalPage() {
  return (
    <>
      <PageHeader eyebrow="Legal" title="Notices." />
      <div className="container-site grid gap-12 py-16 pb-28 lg:grid-cols-12">
        <nav aria-label="Sections" className="lg:col-span-3">
          <ul className="space-y-2 text-[0.9375rem] lg:sticky lg:top-24">
            {sections.map((s) => <li key={s.id}><a href={`#${s.id}`} className="hover:underline">{s.title}</a></li>)}
          </ul>
        </nav>
        <div className="space-y-16 lg:col-span-7">
          {sections.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-24 border-t border-line-strong pt-6">
              <h2 className="display-m">{s.title}</h2>
              <div className="mt-6 space-y-4 text-[1rem] leading-relaxed body-muted">
                {s.body.map((b) => <p key={b.slice(0, 30)}>{b}</p>)}
              </div>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
