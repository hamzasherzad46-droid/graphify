import type { CategoryId, PropertyType, Tenure } from "@/features/marketplace/types";

/**
 * Structured requirements extracted from a natural-language brief.
 *
 * `interpret()` is deterministic and runs in the browser. It can be replaced by a
 * language-model interpreter on the server, provided the model is constrained to
 * return this same shape. Matching (`match.ts`) only ever reads the real listings,
 * so an interpreter cannot invent availability, prices or specifications.
 */
export interface Criteria {
  category?: CategoryId;
  types?: PropertyType[];
  tenure?: Tenure;
  minBedrooms?: number;
  minBathrooms?: number;
  maxPrice?: number;
  /** Price basis the budget was expressed in, when it could be determined. */
  budgetBasis?: "total" | "pcm" | "pppw" | "per-annum";
  minAreaSqFt?: number;
  towns?: string[];
  garden?: boolean;
  parking?: boolean;
  garage?: boolean;
  outdoorSpace?: boolean;
  petsAllowed?: boolean;
  furnished?: boolean;
  billsIncluded?: boolean;
  lift?: boolean;
  concierge?: boolean;
  goodSchools?: boolean;
  nearStation?: boolean;
  nearUniversity?: boolean;
  has3D?: boolean;
  householdSize?: number;
}

export type CriteriaKey = keyof Criteria;

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  single: 1, double: 2, a: 1, an: 1,
};

const NUM = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)";

function toNumber(token: string): number | undefined {
  const t = token.toLowerCase();
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return NUMBER_WORDS[t];
}

function has(text: string, ...patterns: RegExp[]): boolean {
  return patterns.some((p) => p.test(text));
}

/** Parses "£1.2m", "900k", "£2,650", "1,450,000". */
function parseMoney(raw: string): number | undefined {
  const m = raw.toLowerCase().replace(/[£,\s]/g, "").match(/^(\d+(?:\.\d+)?)(k|m|million|thousand)?$/);
  if (!m) return undefined;
  let n = parseFloat(m[1]);
  const unit = m[2];
  if (unit === "k" || unit === "thousand") n *= 1_000;
  if (unit === "m" || unit === "million") n *= 1_000_000;
  return Math.round(n);
}

/**
 * Places recognised even when nothing is listed there, so that a search for one
 * returns "no match" instead of a property somewhere else.
 */
const UK_TOWNS = [
  "Aberdeen", "Bath", "Belfast", "Birmingham", "Bournemouth", "Bradford", "Brighton", "Bristol", "Cambridge", "Canterbury",
  "Cardiff", "Cheltenham", "Chester", "Coventry", "Derby", "Dundee", "Durham", "Edinburgh", "Exeter", "Glasgow", "Gloucester",
  "Harrogate", "Hull", "Leeds", "Leicester", "Lincoln", "Liverpool", "London", "Manchester", "Milton Keynes", "Newcastle",
  "Norwich", "Nottingham", "Oxford", "Plymouth", "Portsmouth", "Preston", "Reading", "Salford", "Sheffield", "Southampton",
  "Stoke-on-Trent", "Sunderland", "Swansea", "Swindon", "Winchester", "Wolverhampton", "Worcester", "York",
];

/** Everyday words as well as places: only read as a town after "in", "near" and similar. */
const AMBIGUOUS_TOWNS = new Set(["Bath", "Reading"]);

function mentionsTown(text: string, town: string): boolean {
  const before = AMBIGUOUS_TOWNS.has(town) ? "\\b(?:in|near|around|to|central) " : "\\b";
  return new RegExp(`${before}${town.toLowerCase()}\\b`).test(text);
}

export function interpret(input: string, knownTowns: string[] = []): Criteria {
  const text = ` ${input.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ")} `;
  const c: Criteria = {};

  // ── Category and type ───────────────────────────────────────────────
  const types: PropertyType[] = [];
  if (has(text, /\bsemi[- ]?detached\b/, /\bsemi\b/)) types.push("Semi-detached house");
  else if (has(text, /\bdetached\b/)) types.push("Detached house");
  if (has(text, /\bterrace(d)?\b/, /\btownhouse\b/)) types.push("Terraced house");
  if (has(text, /\bpenthouse\b/)) types.push("Penthouse");
  if (has(text, /\bserviced\b/)) types.push("Serviced apartment");
  if (has(text, /\bpbsa\b/, /purpose[- ]built/, /\bhalls?\b/)) types.push("Purpose-built student accommodation");
  if (has(text, /\bstudent studio\b/, /\bstudios?\b.*\bstudent/, /\bstudent.*\bstudios?\b/)) types.push("Student studio");
  if (has(text, /\bshared (student )?house\b/, /\bhouse ?share\b/, /\bhmo\b/)) types.push("Shared student house");
  if (has(text, /\boffices?\b/, /\bworkspace\b/)) types.push("Office");
  if (has(text, /\bretail\b/, /\bshop(front)?\b/)) types.push("Retail unit");
  if (has(text, /\bwarehouse\b/, /\blogistics\b/, /\bdistribution\b/)) types.push("Warehouse");
  if (has(text, /\bindustrial\b/, /\bfactory\b/, /\bworkshop\b/)) types.push("Industrial unit");
  if (types.length) c.types = types;

  if (has(text, /\bstudents?\b/, /\buniversity\b/, /\buni\b/, /\bacademic\b/, /\bpbsa\b/, /\bhalls?\b/, /\bpostgrad/, /\bundergrad/)) {
    c.category = "academic";
  } else if (types.some((t) => ["Office", "Retail unit", "Warehouse", "Industrial unit"].includes(t)) || has(text, /\bcommercial\b/, /\bbusiness premises\b/)) {
    c.category = "commercial";
  } else if (types.some((t) => ["Penthouse", "Serviced apartment"].includes(t)) || has(text, /\bflats?\b/, /\bapartments?\b/, /\bpenthouse\b/)) {
    c.category = "apartments";
  } else if (types.some((t) => t.endsWith("house")) || has(text, /\bhouses?\b/, /\bhomes?\b/, /\bfamily\b/, /\bcottage\b/, /\bvilla\b/)) {
    c.category = "homes";
  }

  // ── Tenure ──────────────────────────────────────────────────────────
  if (has(text, /\bto rent\b/, /\brent(al|ing)?\b/, /\bto let\b/, /\blet\b/, /\blease\b/, /\btenancy\b/, /\bper (week|month|annum)\b/, /\bpcm\b/, /\bpw\b/, /\ba (week|month)\b/)) {
    c.tenure = "rent";
  } else if (has(text, /\bbuy(ing)?\b/, /\bpurchase\b/, /\bfor sale\b/, /\bmortgage\b/, /\bown\b/)) {
    c.tenure = "sale";
  }
  if (c.category === "academic") c.tenure = "rent";

  // ── Household ───────────────────────────────────────────────────────
  const household = text.match(new RegExp(`family of ${NUM}\\b`)) ?? text.match(new RegExp(`\\b(?:we are|we're|there are) ${NUM}\\b`));
  if (household) c.householdSize = toNumber(household[1]);

  // ── Rooms ───────────────────────────────────────────────────────────
  const beds = text.match(new RegExp(`\\b${NUM}[- ]?(?:bed(?:room)?s?|br)\\b`));
  if (beds) c.minBedrooms = toNumber(beds[1]);
  const baths = text.match(new RegExp(`\\b${NUM}[- ]?(?:bath(?:room)?s?)\\b`));
  if (baths) c.minBathrooms = toNumber(baths[1]);
  if (!c.minBedrooms && c.householdSize && c.category !== "academic" && c.category !== "commercial") {
    // A family of four typically needs at least three bedrooms; shown as an assumption in the UI.
    c.minBedrooms = Math.max(1, c.householdSize - 1);
  }

  // ── Budget ──────────────────────────────────────────────────────────
  const money = "£?\\s?(\\d[\\d,]*(?:\\.\\d+)?\\s?(?:k|m|million|thousand)?)";
  const budget =
    text.match(new RegExp(`(?:under|below|up to|upto|max(?:imum)?|budget(?: of| is)?|no more than|less than|around|about|within)\\s+${money}`)) ??
    text.match(new RegExp(`£\\s?(\\d[\\d,]*(?:\\.\\d+)?\\s?(?:k|m|million|thousand)?)`));
  if (budget) {
    const value = parseMoney(budget[1]);
    if (value) {
      c.maxPrice = value;
      const after = text.slice((budget.index ?? 0) + budget[0].length, (budget.index ?? 0) + budget[0].length + 24);
      if (/^\s*(?:a|per|\/)\s*(?:week|wk)|^\s*pw\b|^\s*pppw/.test(after)) c.budgetBasis = "pppw";
      else if (/^\s*(?:a|per|\/)\s*(?:month|calendar month)|^\s*pcm/.test(after)) c.budgetBasis = "pcm";
      else if (/^\s*(?:a|per|\/)\s*(?:year|annum)|^\s*pa\b/.test(after)) c.budgetBasis = "per-annum";
      else if (value >= 100_000 && c.category !== "commercial") c.budgetBasis = "total";
      if (c.budgetBasis === "total" && !c.tenure) c.tenure = "sale";
      if ((c.budgetBasis === "pcm" || c.budgetBasis === "pppw") && !c.tenure) c.tenure = "rent";
    }
  }

  // ── Size ────────────────────────────────────────────────────────────
  const size = text.match(/(\d[\d,]*)\s?(?:sq\.? ?ft|square feet|sqft)/);
  if (size) c.minAreaSqFt = parseInt(size[1].replace(/,/g, ""), 10);

  // ── Location ────────────────────────────────────────────────────────
  const towns = [...new Set([...knownTowns, ...UK_TOWNS])].filter((t) => mentionsTown(text, t));
  if (towns.length) c.towns = towns;

  // ── Features ────────────────────────────────────────────────────────
  if (has(text, /\bgardens?\b/, /\blawn\b/)) c.garden = true;
  if (has(text, /\bparking\b/, /\bdriveway\b/, /\bpark (the|our|a|two) cars?\b/, /\bcar space\b/)) c.parking = true;
  if (has(text, /\bgarage\b/)) c.garage = true;
  if (has(text, /\bterrace\b(?!d)/, /\bbalcony\b/, /\boutdoor space\b/, /\broof terrace\b/)) {
    if (!c.types?.includes("Terraced house") || /\broof terrace\b|\bbalcony\b|\boutdoor space\b/.test(text)) c.outdoorSpace = true;
  }
  if (has(text, /\bpets?\b/, /\bdogs?\b/, /\bcats?\b/)) c.petsAllowed = true;
  if (has(text, /\bfurnished\b/)) c.furnished = true;
  if (has(text, /\bbills included\b/, /\binclusive of bills\b/, /\ball[- ]inclusive\b/)) c.billsIncluded = true;
  if (has(text, /\blift\b/, /\bstep[- ]free\b/, /\belevator\b/)) c.lift = true;
  if (has(text, /\bconcierge\b/, /\bporter\b/)) c.concierge = true;
  if (has(text, /\bschools?\b/, /\bcatchment\b/, /\bofsted\b/)) c.goodSchools = true;
  if (has(text, /\bstation\b/, /\btransport links\b/, /\bcommut/, /\bnear (the )?(tube|train|metro)/)) c.nearStation = true;
  if (c.category === "academic" || has(text, /\bnear (the )?(university|campus)\b/, /\bclose to (the )?(university|campus)\b/)) c.nearUniversity = true;
  if (has(text, /\b3d\b/, /\bvirtual tour\b/, /\bwalkthrough\b/)) c.has3D = true;

  return c;
}

const NUMBER_NAMES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export function numberWord(n: number): string {
  return NUMBER_NAMES[n] ?? String(n);
}
