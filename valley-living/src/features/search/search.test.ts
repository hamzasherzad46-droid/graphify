import { describe, expect, it } from "vitest";
import { properties } from "@/data/properties";
import { interpret } from "./interpret";
import { search } from "./match";
import { EXAMPLES, QUICK } from "./examples";

const towns = [...new Set(properties.map((p) => p.location.town))];
const run = (q: string) => search(interpret(q, towns), properties);

describe("interpret", () => {
  it("reads the family brief", () => {
    const c = interpret("We are a family of four looking for a four-bedroom house with three bathrooms, a garden, parking and good schools nearby.", towns);
    expect(c).toMatchObject({ category: "homes", minBedrooms: 4, minBathrooms: 3, garden: true, parking: true, goodSchools: true, householdSize: 4 });
  });
  it("reads budgets with units and basis", () => {
    expect(interpret("2 bed flat under £1.2m").maxPrice).toBe(1_200_000);
    const r = interpret("student studio in Edinburgh up to £300 a week", towns);
    expect(r).toMatchObject({ category: "academic", maxPrice: 300, budgetBasis: "pppw", towns: ["Edinburgh"], tenure: "rent" });
  });
  it("reads commercial briefs", () => {
    expect(interpret("warehouse of at least 15,000 sq ft near Manchester", towns)).toMatchObject({ category: "commercial", types: ["Warehouse"], minAreaSqFt: 15000 });
  });
});

describe("search", () => {
  it("puts the Stoke Bishop house first for the family brief, with no compromises", () => {
    const r = run("We are a family of four looking for a four-bedroom house with three bathrooms, a garden, parking and good schools nearby.");
    expect(r.matches[0].property.slug).toBe("stoke-park-road-stoke-bishop-bristol");
    expect(r.matches[0].compromises).toEqual([]);
  });
  it("reports compromises honestly", () => {
    const r = run("five-bedroom house with three bathrooms, a garden, parking and good schools");
    expect(r.matches[0].property.slug).toBe("stoke-park-road-stoke-bishop-bristol");
    expect(r.matches[0].compromises.join(" ")).toMatch(/fewer than the five/);
  });
  it("keeps sponsored listings separate from organic matches", () => {
    const house = properties.find((p) => p.category === "homes")!;
    const r = search(interpret("house with a garden and parking", towns), [house, { ...house, id: "sponsored-copy", sponsored: true }]);
    expect(r.matches.length).toBe(1);
    expect(r.matches.every((m) => !m.property.sponsored)).toBe(true);
    expect(r.sponsored.every((m) => m.property.sponsored)).toBe(true);
    expect(r.sponsored.length).toBeGreaterThan(0);
  });
  it("never returns listings outside a named town", () => {
    const r = run("apartment in Edinburgh");
    expect([...r.matches, ...r.sponsored].every((m) => m.property.location.town === "Edinburgh")).toBe(true);
  });
  it("does not offer another town when nothing is listed in the one named", () => {
    for (const q of ["flat in Manchester", "house in Bath", "student studio in Cardiff", "office in Birmingham"]) {
      const r = run(q);
      expect(r.matches.length + r.sponsored.length, q).toBe(0);
    }
  });
  it("does not mistake a bath for the city of Bath", () => {
    expect(interpret("4 bed 3 bath house", towns).towns).toBeUndefined();
    expect(run("4 bed 3 bath house").matches.length).toBe(1);
  });
  it("finds a listing for every one-tap search and example", () => {
    for (const q of [...QUICK.map(([, brief]) => brief), ...EXAMPLES]) expect(run(q).matches.length, q).toBeGreaterThan(0);
  });
  it("returns nothing rather than inventing a match", () => {
    const r = run("ten-bedroom castle in Cardiff");
    expect(r.matches.length + r.sponsored.length).toBe(0);
  });
});

describe("demo data", () => {
  it("has one listing in each category", () => {
    expect(properties.map((p) => p.category).sort()).toEqual(["academic", "apartments", "commercial", "homes"]);
  });
  it("is labelled as demonstration data", () => {
    expect(properties.every((p) => p.demo)).toBe(true);
  });
  it("has unique slugs and floor plans for every listing", () => {
    expect(new Set(properties.map((p) => p.slug)).size).toBe(properties.length);
    expect(properties.every((p) => p.floorPlans.length > 0 && p.photos.length >= 2)).toBe(true);
  });
});
