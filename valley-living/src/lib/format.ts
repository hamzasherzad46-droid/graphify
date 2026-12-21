import type { Property } from "@/features/marketplace/types";

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });

export function formatGBP(n: number): string {
  return gbp.format(n);
}

const BASIS_SUFFIX: Record<Property["priceBasis"], string> = {
  guide: "",
  "offers-over": "",
  pcm: " pcm",
  pppw: " pppw",
  "per-annum": " per annum",
};

const BASIS_PREFIX: Record<Property["priceBasis"], string> = {
  guide: "Guide price ",
  "offers-over": "Offers over ",
  pcm: "",
  pppw: "",
  "per-annum": "",
};

export function formatPrice(p: Pick<Property, "price" | "priceBasis">, withPrefix = false): string {
  return `${withPrefix ? BASIS_PREFIX[p.priceBasis] : ""}${formatGBP(p.price)}${BASIS_SUFFIX[p.priceBasis]}`;
}

export function priceBasisLabel(p: Pick<Property, "priceBasis">): string {
  return {
    guide: "Guide price",
    "offers-over": "Offers over",
    pcm: "Per calendar month",
    pppw: "Per person per week",
    "per-annum": "Per annum, exclusive",
  }[p.priceBasis];
}

export function formatArea(sqft: number): string {
  const sqm = Math.round(sqft * 0.092903);
  return `${sqft.toLocaleString("en-GB")} sq ft · ${sqm.toLocaleString("en-GB")} m²`;
}

export function specLine(p: Property): string {
  if (p.category === "commercial") return `${p.type} · ${p.areaSqFt.toLocaleString("en-GB")} sq ft`;
  const parts = [p.bedrooms === 1 && p.category === "academic" ? "Studio" : `${p.bedrooms} bed`, `${p.bathrooms} bath`];
  if (p.receptions) parts.push(`${p.receptions} reception`);
  return parts.join(" · ");
}
