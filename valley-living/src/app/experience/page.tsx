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
        lede="Built from measured floor plans. Orbit the whole property, stand in any room at eye level, rearrange the furniture and try different finishes."
      />
      <div className="container-site py-12 pb-28">
        <ExperienceChooser models={models} />
      </div>
    </>
  );
}
