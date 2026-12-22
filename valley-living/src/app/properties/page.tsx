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
            Every one with a measured plan. Or <Link href="/search/" className="link-rule text-graphite">describe what you need</Link>.
          </>
        }
      />
      <div className="container-site pb-12 md:pb-16">
        <Suspense fallback={<p className="py-16 text-concrete-dark">Loading properties…</p>}>
          <Marketplace listings={allProperties()} towns={knownTowns()} />
        </Suspense>
      </div>
    </>
  );
}
