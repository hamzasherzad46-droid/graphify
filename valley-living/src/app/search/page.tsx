import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { allProperties, knownTowns } from "@/features/marketplace/repository";
import { SearchResults } from "@/features/search/SearchResults";

export const metadata: Metadata = {
  title: "Property search",
  description: "Describe the property you need in your own words. We search our listings and explain each match and compromise.",
};

export default function SearchPage() {
  return (
    <>
      <PageHeader
        eyebrow="Property search"
        title="Describe it in your own words."
        lede="Tell us who it is for and what matters. We read the brief, search our listings and explain each match, including where it falls short."
      />
      <div className="container-site py-14 pb-28">
        <Suspense fallback={null}>
          <SearchResults listings={allProperties()} towns={knownTowns()} />
        </Suspense>
      </div>
    </>
  );
}
