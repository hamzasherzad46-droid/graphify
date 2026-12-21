import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Section } from "@/components/Section";
import { sitePhoto } from "@/data/media";
import { mediaUrl } from "@/lib/media";
import { FloorPlanSvg } from "@/features/viewer3d/FloorPlanSvg";
import { Drawing } from "@/features/studio/Drawing";
import { stokeBishopGround } from "@/data/plans";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Our Services",
  description: "Property photography, measured floor plans, interactive 3D models, transformation visualisation, property websites and marketing.",
};

const services: { id: string; name: string; lede: string; points: string[]; image?: { src: string; alt: string }; visual?: ReactNode; link: { href: string; label: string } }[] = [
  {
    id: "photography",
    name: "Property photography",
    lede: "Architectural photography of interiors and exteriors, shot in natural light with corrected verticals.",
    points: ["Interiors and exteriors", "Twilight and detail photography", "Aerial photography where permitted", "Retouching without misleading alteration"],
    image: sitePhoto("service-photography.jpg", "Interior detail with natural light"),
    link: { href: "/properties/", label: "See our photography in the marketplace" },
  },
  {
    id: "plans",
    name: "Measured floor plans",
    lede: "Laser-measured plans drawn in a consistent architectural style, with room dimensions and areas.",
    points: ["Measured on site", "Room dimensions and floor areas", "PDF, SVG and print-ready formats", "The basis for every 3D model"],
    visual: <div className="flex h-full items-center justify-center bg-paper p-6 md:p-10"><FloorPlanSvg plan={stokeBishopGround} className="h-full max-h-[460px] w-full" title="Example measured ground-floor plan" /></div>,
    link: { href: "/properties/stoke-park-road-stoke-bishop-bristol/#plans", label: "View an example floor plan" },
  },
  {
    id: "3d",
    name: "Interactive 3D models",
    lede: "Browser-based models generated from the measured plan, with furniture, layouts and finishes visitors can change.",
    points: ["Orbit, zoom and eye-level views", "Movable, restylable furniture", "Alternative layouts and finishes", "Floor plan shown alongside"],
    visual: (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={mediaUrl("media/site/service-3d.jpg")} alt="Cut-away 3D model of a furnished two-bedroom apartment, generated from its floor plan" loading="lazy" />
    ),
    link: { href: "/experience/", label: "Open the 3D viewer" },
  },
  {
    id: "studio",
    name: "Transformation visualisation",
    lede: "Conceptual before-and-after drawings of extensions, loft conversions and alterations, to help buyers see potential.",
    points: ["Extensions and conservatories", "Loft conversions and garages", "Interior reconfiguration", "Clearly labelled as conceptual"],
    visual: <div className="h-full bg-[#ecebe5] p-4"><Drawing view="front" options={new Set(["singleStorey", "garage", "windows"])} id="svc" /></div>,
    link: { href: "/studio/", label: "Open the transformation studio" },
  },
  {
    id: "web",
    name: "Property websites",
    lede: "Branded websites for developers and landlords, with listings, 3D models and enquiry handling built in.",
    points: ["Designed to your brand", "Listing management", "Hosting and maintenance", "Monthly performance reporting"],
    image: sitePhoto("service-web.jpg", "Office building in a city centre"),
    link: { href: "/for-businesses/", label: "Services for businesses" },
  },
];

export default function ServicesPage() {
  return (
    <>
      <PageHeader eyebrow="Our Services" title="Production, technology and presentation." lede="Everything a property needs to be understood online, produced by one team to one standard." />
      <nav aria-label="Services" className="border-b border-line">
        <ul className="container-site flex gap-8 overflow-x-auto py-4 text-[0.875rem]">
          {services.map((s) => (
            <li key={s.id}><a href={`#${s.id}`} className="whitespace-nowrap text-graphite/70 hover:text-graphite">{s.name}</a></li>
          ))}
        </ul>
      </nav>
      {services.map((s, i) => (
        <Section key={s.id} id={s.id} tone={i % 2 ? "parchment" : "paper"} labelledBy={`${s.id}-t`} className="scroll-mt-20">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className={`lg:row-start-1 lg:col-span-6 ${i % 2 ? "lg:col-start-7" : "lg:col-start-1"}`}>
              <div className="photo-frame aspect-[4/3]">
                {s.visual ?? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.image!.src} alt={s.image!.alt} loading="lazy" />
                )}
              </div>
            </div>
            <div className={`lg:row-start-1 lg:col-span-5 ${i % 2 ? "lg:col-start-1" : "lg:col-start-8"}`}>
              <p className="figure eyebrow text-concrete-dark">0{i + 1}</p>
              <h2 id={`${s.id}-t`} className="display-m mt-4">{s.name}</h2>
              <p className="lede mt-5">{s.lede}</p>
              <ul className="mt-8 border-t border-line">
                {s.points.map((p) => <li key={p} className="border-b border-line py-3 text-[0.9375rem]">{p}</li>)}
              </ul>
              <Link href={s.link.href} className="link-rule mt-8 inline-block text-[0.9375rem]">{s.link.label} →</Link>
            </div>
          </div>
        </Section>
      ))}
    </>
  );
}
