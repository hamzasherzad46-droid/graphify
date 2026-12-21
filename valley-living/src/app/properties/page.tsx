import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Marketplace } from "@/features/marketplace/Marketplace";
import { allProperties, knownTowns } from "@/features/marketplace/repository";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Properties",
  description: "Academic, residential, apartment and commercial property, each with architectural photography, a measured floor plan and, where available, an interactive 3D model.",
};

export default function PropertiesPage() {
  return (
    <>
      <PageHeader
        eyebrow="Properties"
        title="The marketplace."
        lede={
          <>
            A small collection, each one photographed and measured by our team. Prefer to explain what you need?{" "}
            <Link href="/search/" className="link-rule text-graphite">Search in your own words</Link>.
          </>
        }
      />
      <div className="container-site pb-28">
        <Suspense fallback={<p className="py-16 text-concrete-dark">Loading properties…</p>}>
          <Marketplace listings={allProperties()} towns={knownTowns()} />
        </Suspense>
      </div>
    </>
  );
}
