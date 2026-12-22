import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { Section } from "@/components/Section";
import { Tabs } from "@/components/Tabs";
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

const terms = [
  ["Fixed monthly fee", "Agreed in advance, based on the size of the portfolio and the production schedule. No surprise invoices."],
  ["No sale or rental commission", "We do not take a percentage of sales, rents or lettings. Enquiries go directly to your team."],
  ["You own the site", "Your domain, your brand and your content. Photography and plans are licensed to you for marketing."],
];

export default function ForBusinessesPage() {
  const photo = sitePhoto("business.jpg", "Red-brick office building with a glazed entrance");
  return (
    <>
      <PageHeader
        eyebrow="For Businesses"
        title="Your properties, on your own website."
        lede="For developers, landlords, student accommodation operators and commercial property companies."
      >
        <a href="#proposal" className="btn btn-primary mt-4 w-full sm:w-auto">Request a proposal</a>
      </PageHeader>

      <div className="container-site pb-10 md:pb-14">
        <Tabs
          label="About the service"
          sticky
          items={[
            {
              id: "included",
              label: "What you get",
              content: (
                <>
                  {/* Phones: titles first, detail on tap */}
                  <ul className="border-t border-line-strong md:hidden">
                    {included.map(([t, d]) => (
                      <li key={t} className="border-b border-line">
                        <details className="group">
                          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 text-[0.9375rem] font-medium [&::-webkit-details-marker]:hidden">
                            {t}
                            <span aria-hidden className="text-[1.25rem] font-normal text-concrete-dark transition-transform group-open:rotate-45">+</span>
                          </summary>
                          <p className="pb-3 text-[0.9375rem] leading-normal body-muted">{d}</p>
                        </details>
                      </li>
                    ))}
                  </ul>
                  <dl className="hidden gap-x-10 border-t border-line-strong md:grid md:grid-cols-2">
                    {included.map(([t, d]) => (
                      <div key={t} className="border-b border-line py-3">
                        <dt className="font-medium">{t}</dt>
                        <dd className="text-[0.9375rem] leading-normal body-muted">{d}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ),
            },
            {
              id: "clients",
              label: "Who it’s for",
              content: (
                <div className="grid gap-5 lg:grid-cols-12 lg:gap-10">
                  <div className="photo-frame aspect-[5/2] lg:col-span-5 lg:aspect-auto">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.src} alt={photo.alt} loading="lazy" />
                  </div>
                  <ul className="grid gap-x-8 border-t border-line-strong sm:grid-cols-2 lg:col-span-7">
                    {clients.map(([t, d]) => (
                      <li key={t} className="border-b border-line py-3.5">
                        <h2 className="heading-s">{t}</h2>
                        <p className="mt-1 text-[0.9375rem] leading-normal body-muted">{d}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ),
            },
            {
              id: "pricing",
              label: "Pricing",
              content: (
                <div className="bg-olive p-5 text-paper md:p-8">
                  <h2 className="display-m">A monthly service agreement. No commission.</h2>
                  <ul className="mt-5 grid gap-x-8 md:grid-cols-3">
                    {terms.map(([t, d]) => (
                      <li key={t} className="border-t border-line-inverse py-4">
                        <p className="heading-s">{t}</p>
                        <p className="mt-1 text-[0.9375rem] leading-normal text-paper/80">{d}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ),
            },
            {
              id: "process",
              label: "How it works",
              content: (
                <ol className="grid gap-x-6 md:grid-cols-4">
                  {process.map(([t, d], i) => (
                    <li key={t} className="border-t border-line-strong py-3.5">
                      <p className="heading-s">{i + 1}. {t}</p>
                      <p className="mt-1 text-[0.9375rem] leading-normal body-muted">{d}</p>
                    </li>
                  ))}
                </ol>
              ),
            },
          ]}
        />
      </div>

      <Section tone="parchment" id="proposal" labelledBy="proposal-title">
        <div className="grid gap-5 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-4">
            <h2 id="proposal-title" className="display-l">Request a proposal</h2>
            <p className="mt-2 text-[0.9375rem] body-muted">Two short steps. We reply within two working days.</p>
          </div>
          <div className="lg:col-span-8">
            <CorporateEnquiryForm />
          </div>
        </div>
      </Section>
    </>
  );
}
