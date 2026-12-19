/**
 * Checks a DEXA George narrative against FACTS. Numbers and statuses must match;
 * diagnosis language and invented grades are flagged.
 */
import type { DexaCategoryId } from "./reference";
import type { DexaFacts, DexaNarrative, DexaNarrativeSection, DexaReviewFlag } from "./interpret-types";
import { DEXA_NARRATIVE_CATEGORIES } from "./interpret-types";

const DIAGNOSIS =
  /\b(you have osteoporosis|you have sarcopenia|you have obes(?:e|ity)|diagnosed with|this (?:confirms|means) (?:you have )?osteoporosis|osteopenia|prescribe|dosage|mg\/day|guaranteed?|will cure)\b/i;

/** Concern language that must not be applied to Optimal adiposity (low fat is favourable). */
const LOW_FAT_CONCERN =
  /\b(too low|too little|deficient|deficiency|insufficient|worryingly low|concerning(?:ly)? low|needs? raising|should (?:be )?(?:higher|increase)|underfat|fat deficit)\b/i;

const ADIPOSITY_IDS = new Set([
  "dexa:percentFat",
  "dexa:fatMassIndex",
  "dexa:trunkLegsFatRatio",
  "dexa:trunkLimbFatMassRatio",
  "dexa:vatAreaCm2",
  "dexa:androidGynoidRatio",
  "dexa:fatMassKg",
]);

const NUMBER = /(?<![\w.])(-?\d+(?:\.\d+)?)(?![\w.])/g;

function text(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000b-\u001f]+/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, max);
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function allIds(facts: DexaFacts): Set<string> {
  return new Set([
    ...facts.measures.map((m) => m.id),
    ...facts.blood.map((b) => b.id),
    ...facts.vald.map((v) => v.id),
    ...facts.vo2.map((v) => v.id),
  ]);
}

function allowedNumbers(facts: DexaFacts): Set<string> {
  const set = new Set<string>();
  const add = (value: string | number | null | undefined) => {
    if (value === null || value === undefined) return;
    const raw = String(value).replace(/,/g, "");
    if (!raw) return;
    set.add(raw);
    const n = Number(raw);
    if (Number.isFinite(n)) {
      set.add(String(n));
      set.add(n.toFixed(1));
      set.add(n.toFixed(2));
      set.add(n.toFixed(3));
      set.add(Math.round(n).toString());
    }
  };
  add(facts.ageYears);
  for (const measure of facts.measures) {
    add(measure.display);
    add(measure.percentile);
    add(measure.zScore);
  }
  for (const row of [...facts.blood, ...facts.vald, ...facts.vo2]) {
    add(row.display);
  }
  // Status band cut-offs that may appear in explanations.
  add(1);
  add(1.645);
  return set;
}

export function sanitizeDexaNarrative(
  raw: unknown,
  facts: DexaFacts
): { narrative: DexaNarrative; flags: DexaReviewFlag[] } {
  const input = record(raw);
  const flags: DexaReviewFlag[] = [];
  const known = allIds(facts);

  const metricIds = (value: unknown, where: string): string[] => {
    const kept: string[] = [];
    for (const id of list(value)) {
      if (typeof id !== "string") continue;
      if (!known.has(id)) {
        flags.push({ where, detail: `Cites ${id}, which is not in FACTS.`, kind: "unknown_metric" });
        continue;
      }
      if (!kept.includes(id)) kept.push(id);
    }
    return kept.slice(0, 12);
  };

  const sections: DexaNarrativeSection[] = [];
  for (const entry of list(input.sections).slice(0, 10)) {
    const row = record(entry);
    const category = text(row.category, 40);
    if (!(DEXA_NARRATIVE_CATEGORIES as readonly string[]).includes(category)) continue;
    const title = text(row.title, 80);
    const body = text(row.body, 1200);
    if (!title || !body) continue;
    sections.push({
      category: category as DexaNarrativeSection["category"],
      title,
      body,
      metricIds: metricIds(row.metricIds, `section:${title}`),
    });
  }

  const narrative: DexaNarrative = {
    headline: text(input.headline, 220),
    sections,
    raise: list(input.raise)
      .map((entry) => text(entry, 280))
      .filter(Boolean)
      .slice(0, 8),
    limitations: list(input.limitations)
      .map((entry) => text(entry, 280))
      .filter(Boolean)
      .slice(0, 6),
  };
  return { narrative, flags };
}

export function narrativeIsUsable(narrative: DexaNarrative): boolean {
  return Boolean(narrative.headline) && narrative.sections.length >= 1;
}

export function verifyDexaNarrative(narrative: DexaNarrative, facts: DexaFacts): DexaReviewFlag[] {
  const flags: DexaReviewFlag[] = [];
  const numbers = allowedNumbers(facts);
  const known = allIds(facts);
  const hasBlood = facts.blood.length > 0;
  const hasVald = facts.vald.length > 0;
  const hasVo2 = facts.vo2.length > 0;

  const scanText = (where: string, body: string, metricIds: string[]) => {
    if (DIAGNOSIS.test(body)) {
      flags.push({ where, detail: "Uses diagnosis or treatment language that is not allowed.", kind: "diagnosis" });
    }
    for (const id of metricIds) {
      if (!known.has(id)) {
        flags.push({ where, detail: `Cites ${id}, which is not in FACTS.`, kind: "unknown_metric" });
      }
    }
    if (/\bblood\b|\blab\b|\bbiomarker/i.test(body) && !hasBlood) {
      flags.push({ where, detail: "Mentions blood results, but none are in FACTS.", kind: "missing_source" });
    }
    if (/\bvald\b|\bstrength test/i.test(body) && !hasVald) {
      flags.push({ where, detail: "Mentions VALD strength, but none is in FACTS.", kind: "missing_source" });
    }
    if (/\bvo2\b|\baerobic fitness|cardio fitness/i.test(body) && !hasVo2) {
      flags.push({ where, detail: "Mentions VO2, but none is in FACTS.", kind: "missing_source" });
    }
    // Invented Optimal/Suboptimal that contradicts FACTS for a cited DEXA measure.
    for (const id of metricIds) {
      if (!id.startsWith("dexa:")) continue;
      const measure = facts.measures.find((m) => m.id === id);
      if (!measure || measure.status === "unclassified") continue;
      const label = measure.status === "optimal" ? "optimal" : measure.status === "suboptimal" ? "suboptimal" : "out of range";
      const wrong =
        measure.status === "optimal"
          ? /\b(suboptimal|out of range)\b/i
          : measure.status === "suboptimal"
            ? /\b(optimal|out of range)\b/i
            : /\b(optimal|suboptimal)\b/i;
      // Only flag when the sentence clearly assigns a conflicting grade near the measure label — keep light.
      if (body.toLowerCase().includes(measure.label.toLowerCase()) && wrong.test(body) && !new RegExp(label, "i").test(body)) {
        flags.push({
          where,
          detail: `Status wording for ${measure.label} may not match FACTS (${measure.status}).`,
          kind: "status",
        });
      }
      if (
        measure.status === "optimal" &&
        ADIPOSITY_IDS.has(id) &&
        LOW_FAT_CONCERN.test(body) &&
        (body.toLowerCase().includes(measure.label.toLowerCase()) ||
          /\b(body fat|fat mass|fmi|visceral fat|android)\b/i.test(body))
      ) {
        flags.push({
          where,
          detail: `Treats Optimal adiposity (${measure.label}) as a low-fat concern; low fat is favourable.`,
          kind: "status",
        });
      }
    }
    let match: RegExpExecArray | null;
    const re = new RegExp(NUMBER.source, "g");
    while ((match = re.exec(body))) {
      const token = match[1];
      if (numbers.has(token)) continue;
      // Allow small integers used as counts of results.
      if (/^\d{1,2}$/.test(token) && Number(token) <= 20) continue;
      flags.push({ where, detail: `Number ${token} is not in FACTS.`, kind: "number" });
    }
  };

  scanText("headline", narrative.headline, []);
  for (const section of narrative.sections) scanText(`section:${section.title}`, section.body, section.metricIds);
  narrative.raise.forEach((line, i) => scanText(`raise:${i + 1}`, line, []));
  narrative.limitations.forEach((line, i) => scanText(`limitations:${i + 1}`, line, []));

  return flags;
}

export function fixableDexaFlags(flags: readonly DexaReviewFlag[]): DexaReviewFlag[] {
  return flags.filter((flag) => flag.kind !== "unknown_metric");
}
