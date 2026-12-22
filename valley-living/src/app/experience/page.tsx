import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { ExperienceChooser } from "@/features/viewer3d/ExperienceChooser";
import { allProperties } from "@/features/marketplace/repository";

export const metadata: Metadata = {
  title: "3D property viewer",
  description: "Explore properties in 3D: orbit, stand in each room, move and restyle furniture, compare layouts and view the floor plan alongside.",
};

export default function ExperiencePage() {
  const models = allProperties()
    .filter((p) => p.has3D)
    .map((p) => ({ slug: p.slug, title: p.title, place: `${p.location.area}, ${p.location.town}`, type: p.type, plans: p.floorPlans }));
  return (
    <>
      <PageHeader
        eyebrow="Interactive 3D"
        title="Every room, at your own pace."
        lede="Stand in any room, move the furniture and change the finishes."
      />
      <div className="container-site pb-12 pt-3 md:pb-16 md:pt-5">
        <ExperienceChooser models={models} />
      </div>
    </>
  );
}
