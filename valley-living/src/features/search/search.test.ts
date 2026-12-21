import { describe, expect, it } from "vitest";
import { properties } from "@/data/properties";
import { interpret } from "./interpret";
import { search } from "./match";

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
    const r = run("four-bedroom house with three bathrooms, a garden, parking and good schools");
    const bath = r.matches.find((m) => m.property.slug === "lansdown-place-bath");
    expect(bath?.compromises.join(" ")).toMatch(/fewer than the three/);
  });
  it("keeps sponsored listings separate from organic matches", () => {
    const r = run("detached house with a garden and parking");
    expect(r.matches.every((m) => !m.property.sponsored)).toBe(true);
    expect(r.sponsored.every((m) => m.property.sponsored)).toBe(true);
    expect(r.sponsored.length).toBeGreaterThan(0);
  });
  it("never returns listings outside a named town", () => {
    const r = run("apartment in Edinburgh");
    expect([...r.matches, ...r.sponsored].every((m) => m.property.location.town === "Edinburgh")).toBe(true);
  });
  it("returns nothing rather than inventing a match", () => {
    const r = run("ten-bedroom castle in Cardiff");
    expect(r.matches.length + r.sponsored.length).toBe(0);
  });
});

describe("demo data", () => {
  it("is labelled as demonstration data", () => {
    expect(properties.every((p) => p.demo)).toBe(true);
  });
  it("has unique slugs and floor plans for every listing", () => {
    expect(new Set(properties.map((p) => p.slug)).size).toBe(properties.length);
    expect(properties.every((p) => p.floorPlans.length > 0 && p.photos.length >= 2)).toBe(true);
  });
});
