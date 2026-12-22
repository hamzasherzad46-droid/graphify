import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Tabs } from "@/components/Tabs";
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

const services: { id: string; tab: string; name: string; lede: string; points: string[]; image?: { src: string; alt: string }; visual?: ReactNode; link: { href: string; label: string } }[] = [
  {
    id: "photography",
    tab: "Photography",
    name: "Property photography",
    lede: "Architectural photography of interiors and exteriors, shot in natural light with corrected verticals.",
    points: ["Interiors and exteriors", "Twilight and detail photography", "Aerial photography where permitted", "Retouching without misleading alteration"],
    image: sitePhoto("service-photography.jpg", "Interior detail with natural light"),
    link: { href: "/properties/", label: "See it in the marketplace" },
  },
  {
    id: "plans",
    tab: "Floor plans",
    name: "Measured floor plans",
    lede: "Laser-measured plans drawn in a consistent architectural style, with room dimensions and areas.",
    points: ["Measured on site", "Room dimensions and floor areas", "PDF, SVG and print-ready formats", "The basis for every 3D model"],
    visual: <div className="flex h-full items-center justify-center bg-paper p-4 md:p-8"><FloorPlanSvg plan={stokeBishopGround} className="h-full max-h-[460px] w-full" title="Example measured ground-floor plan" /></div>,
    link: { href: "/properties/stoke-park-road-stoke-bishop-bristol/#plans", label: "View an example floor plan" },
  },
  {
    id: "3d",
    tab: "3D models",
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
    tab: "Transformations",
    name: "Transformation visualisation",
    lede: "Conceptual before-and-after drawings of extensions, loft conversions and alterations, to help buyers see potential.",
    points: ["Extensions and conservatories", "Loft conversions and garages", "Interior reconfiguration", "Clearly labelled as conceptual"],
    visual: <div className="h-full bg-[#ecebe5] p-4"><Drawing view="front" options={new Set(["singleStorey", "garage", "windows"])} id="svc" /></div>,
    link: { href: "/studio/", label: "Open the transformation studio" },
  },
  {
    id: "web",
    tab: "Websites",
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
      <div className="container-site pb-12 md:pb-16">
        <Tabs
          label="Services"
          sticky
          items={services.map((s) => ({
            id: s.id,
            label: s.tab,
            content: (
              <div className="grid items-center gap-5 lg:grid-cols-12 lg:gap-12">
                <div className="photo-frame aspect-[3/2] lg:col-span-7 lg:aspect-auto lg:h-[min(56vh,30rem)]">
                  {s.visual ?? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.image!.src} alt={s.image!.alt} loading="lazy" />
                  )}
                </div>
                <div className="lg:col-span-5">
                  <h2 className="display-m">{s.name}</h2>
                  <p className="lede mt-2">{s.lede}</p>
                  <ul className="mt-4 border-t border-line">
                    {s.points.map((p) => <li key={p} className="border-b border-line py-2.5 text-[0.9375rem]">{p}</li>)}
                  </ul>
                  <Link href={s.link.href} className="btn btn-secondary mt-5 w-full sm:w-auto">{s.link.label}</Link>
                </div>
              </div>
            ),
          }))}
        />
      </div>
    </>
  );
}
