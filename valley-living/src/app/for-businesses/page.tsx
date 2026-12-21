import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Section, SectionHeader } from "@/components/Section";
import { CorporateEnquiryForm } from "@/features/enquiries/CorporateEnquiryForm";
import { sitePhoto } from "@/data/media";

export const metadata: Metadata = {
  title: "For Businesses",
  description: "Branded property websites with photography, 3D models, floor plans and listing management for developers, landlords, student accommodation operators and commercial property companies.",
};

const clients = [
  ["Residential developers", "Launch each scheme with photography, 3D show homes and a plot-by-plot availability website, from pre-launch to final completion."],
  ["Institutional and private landlords", "Keep every unit current with fresh photography and floor plans between tenancies, and let applicants tour remotely."],
  ["Student accommodation operators", "Room types, floor plans and 3D studios that international students can explore before booking from abroad."],
  ["Commercial property companies", "Measured floor plates, fit-out options and suite availability for offices, retail and industrial portfolios."],
];

const included = [
  ["Bespoke property website", "Designed around your brand, on your own domain. Your listings, your enquiries, your data."],
  ["Professional photography", "Interiors, exteriors, aerial where permitted, and twilight. Shot by our team in natural light and lightly edited."],
  ["Interactive 3D property models", "Generated from measured plans, embedded on each listing and on your site."],
  ["Virtual property walkthroughs", "Eye-level tours room by room, on desktop and mobile, without an app."],
  ["Interactive furniture configuration", "Show how a room can be furnished, and let visitors try their own arrangement."],
  ["Digital floor plans", "Measured, drawn in a consistent architectural style, and supplied as PDF and SVG."],
  ["Property listing management", "We publish, update and archive listings as availability changes."],
  ["Website hosting and maintenance", "Hosting, security updates, backups and accessibility checks are included."],
  ["Performance analytics", "Monthly reporting on visits, model engagement and enquiries by property."],
  ["Ongoing marketing support", "New photography for seasonal campaigns, listing copy and portal exports."],
];

const process = [
  ["Brief", "We review the portfolio, your brand and your existing channels, and agree the scope in a written proposal."],
  ["Production", "Our photographers and surveyors visit each property. We draw the plans and build the 3D models."],
  ["Build", "We design and build your website, connect your enquiry inbox, and publish the first listings."],
  ["Service", "Every month we update listings, add new properties and report on performance."],
];

export default function ForBusinessesPage() {
  const photo = sitePhoto("business.jpg", "Red-brick office building with a glazed entrance");
  return (
    <>
      <PageHeader
        eyebrow="For Businesses"
        title="A complete digital property experience, on your own website."
        lede="For developers, landlords, student accommodation operators and commercial property companies who want their properties presented properly, and kept that way."
      >
        <div className="mt-10 flex flex-wrap gap-3">
          <a href="#proposal" className="btn btn-primary">Request a proposal</a>
          <a href="#included" className="btn btn-secondary">What is included</a>
        </div>
      </PageHeader>

      <div className="container-site pt-12">
        <div className="photo-frame aspect-[16/7]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt={photo.alt} />
        </div>
      </div>

      <Section labelledBy="who">
        <SectionHeader index="01" label="Who we work with" id="who" title="Built for portfolios, not single listings." />
        <div className="grid gap-px border-y border-line bg-line md:grid-cols-2">
          {clients.map(([t, d]) => (
            <div key={t} className="bg-paper p-7 md:p-10">
              <h3 className="heading-s">{t}</h3>
              <p className="mt-3 max-w-md text-[0.9375rem] body-muted">{d}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section tone="parchment" id="included" labelledBy="included-title">
        <SectionHeader index="02" label="What is included" id="included-title" title="One agreement. Everything produced and maintained by our team." />
        <dl className="grid gap-x-12 border-t border-line-strong md:grid-cols-2">
          {included.map(([t, d], i) => (
            <div key={t} className="grid grid-cols-[2.5rem_minmax(0,1fr)] border-b border-line py-6">
              <span className="figure text-[0.75rem] text-concrete-dark">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <dt className="text-[1.0625rem] font-medium">{t}</dt>
                <dd className="mt-1.5 text-[0.9375rem] body-muted">{d}</dd>
              </div>
            </div>
          ))}
        </dl>
      </Section>

      <Section tone="olive" labelledBy="model">
        <SectionHeader inverse index="03" label="Commercial model" id="model" title="A monthly service agreement. No commission." />
        <div className="grid gap-12 md:grid-cols-3">
          {[
            ["Fixed monthly fee", "Agreed in advance, based on the size of the portfolio and the production schedule. No surprise invoices."],
            ["No sale or rental commission", "We do not take a percentage of sales, rents or lettings. Enquiries go directly to your team."],
            ["You own the site", "Your domain, your brand and your content. Photography and plans are licensed to you for marketing."],
          ].map(([t, d]) => (
            <div key={t} className="border-t border-line-inverse pt-6">
              <p className="font-display text-[1.75rem] leading-tight">{t}</p>
              <p className="mt-4 text-[0.9375rem] text-paper/75">{d}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section labelledBy="process">
        <SectionHeader index="04" label="How it works" id="process" title="From first visit to a live website." />
        <ol className="grid gap-10 md:grid-cols-4">
          {process.map(([t, d], i) => (
            <li key={t} className="border-t border-graphite pt-5">
              <p className="figure eyebrow text-concrete-dark">Stage {i + 1}</p>
              <p className="heading-s mt-3">{t}</p>
              <p className="mt-2 text-[0.9375rem] body-muted">{d}</p>
            </li>
          ))}
        </ol>
        <p className="mt-12 text-[0.9375rem] body-muted">
          See the tools your visitors would use: <Link href="/experience/" className="link-rule text-graphite">the 3D viewer</Link>,{" "}
          <Link href="/search/" className="link-rule text-graphite">natural-language search</Link> and{" "}
          <Link href="/studio/" className="link-rule text-graphite">the transformation studio</Link>.
        </p>
      </Section>

      <Section tone="parchment" id="proposal" labelledBy="proposal-title">
        <div className="grid gap-14 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="eyebrow text-concrete-dark">05 · Proposal</p>
            <h2 id="proposal-title" className="display-l mt-6">Request a proposal.</h2>
            <p className="mt-6 text-[0.9375rem] body-muted">
              Tell us about your organisation and portfolio. A member of the partnerships team will reply within two working days.
            </p>
          </div>
          <div className="lg:col-span-8">
            <CorporateEnquiryForm />
          </div>
        </div>
      </Section>
    </>
  );
}
