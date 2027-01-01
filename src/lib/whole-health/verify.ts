/**
 * Checks what George wrote against the facts before a person reviews it.
 *
 * The narrative is only ever allowed to restate numbers that are on file. This module:
 *  - rebuilds the narrative from untrusted model output, keeping only the fields we know;
 *  - drops any cited measure that does not exist, and says so;
 *  - finds every numeral in the text and checks it against the numbers in the facts;
 *  - looks for a source being described that is not on file, and for wording the house rules
 *    rule out (diagnosis, doses, promises).
 *
 * Nothing is rewritten. Each finding becomes a flag the reviewing practitioner sees beside
 * the draft, so the decision stays with a person.
 */
import { consolidateNextSteps } from "./next-steps";
import { WHOLE_HEALTH_OFFERINGS } from "./offerings";
import { PILLARS } from "./pillars";
import {
  NEXT_STEP_KINDS,
  PILLAR_IDS,
  type NarrativeConnection,
  type NarrativeNextStep,
  type NarrativePillar,
  type NarrativePoint,
  type NarrativePriority,
  type NextStepKind,
  type PillarId,
  type ReviewFlag,
  type SourceKind,
  type WholeHealthFacts,
  type WholeHealthNarrative,
} from "./types";

export const NARRATIVE_LIMITS = {
  overview: 4,
  strengths: 5,
  priorities: 5,
  connections: 6,
  nextSteps: 12,
  questions: 6,
  gaps: 6,
  limitations: 6,
  pillarPoints: 4,
  metricIds: 8,
} as const;

function text(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000b-\u001f]+/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, max);
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function texts(value: unknown, maxItems: number, maxLength: number): string[] {
  return list(value)
    .map((entry) => text(entry, maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
}

function isPillar(value: unknown): value is PillarId {
  return typeof value === "string" && (PILLAR_IDS as readonly string[]).includes(value);
}

/**
 * Rebuild a narrative from model output. Anything unexpected is dropped rather than trusted.
 * Returns flags for cited measures that are not in the facts.
 */
export function sanitizeNarrative(
  raw: unknown,
  facts: WholeHealthFacts
): { narrative: WholeHealthNarrative; flags: ReviewFlag[] } {
  const input = record(raw);
  const flags: ReviewFlag[] = [];

  const metricIds = (value: unknown, where: string): string[] => {
    const kept: string[] = [];
    for (const entry of list(value)) {
      if (typeof entry !== "string") continue;
      const id = entry.trim();
      if (!id || kept.includes(id)) continue;
      if (!facts.metrics[id]) {
        flags.push({
          kind: "unknown_metric",
          where,
          detail: `Cited "${id.slice(0, 80)}", which is not a result on file. The citation was removed.`,
        });
        continue;
      }
      if (kept.length < NARRATIVE_LIMITS.metricIds) kept.push(id);
    }
    return kept;
  };

  const point = (value: unknown, where: string): NarrativePoint | null => {
    const entry = record(value);
    const title = text(entry.title, 140);
    const detail = text(entry.detail, 900);
    if (!title || !detail) return null;
    return { title, detail, metricIds: metricIds(entry.metricIds, `${where}: ${title}`) };
  };

  const strengths = list(input.strengths)
    .map((entry) => point(entry, "Strengths"))
    .filter((entry): entry is NarrativePoint => entry !== null)
    .slice(0, NARRATIVE_LIMITS.strengths);

  const priorities: NarrativePriority[] = [];
  for (const entry of list(input.priorities)) {
    const built = point(entry, "Priorities");
    const pillar = record(entry).pillar;
    if (!built || !isPillar(pillar)) continue;
    if (priorities.length < NARRATIVE_LIMITS.priorities) priorities.push({ ...built, pillar });
  }

  const connections: NarrativeConnection[] = [];
  for (const entry of list(input.connections)) {
    const built = point(entry, "Connections");
    if (!built) continue;
    const pillars = list(record(entry).pillars).filter(isPillar);
    const unique = pillars.filter((id, index) => pillars.indexOf(id) === index);
    if (unique.length < 2) continue;
    if (connections.length < NARRATIVE_LIMITS.connections) connections.push({ ...built, pillars: unique });
  }

  const pillars: NarrativePillar[] = [];
  for (const entry of list(input.pillars)) {
    const item = record(entry);
    if (!isPillar(item.pillar) || pillars.some((existing) => existing.pillar === item.pillar)) continue;
    const summary = text(item.summary, 900);
    if (!summary) continue;
    const label = PILLARS.find((pillar) => pillar.id === item.pillar)?.label ?? item.pillar;
    pillars.push({
      pillar: item.pillar,
      summary,
      working: texts(item.working, NARRATIVE_LIMITS.pillarPoints, 320),
      watch: texts(item.watch, NARRATIVE_LIMITS.pillarPoints, 320),
      metricIds: metricIds(item.metricIds, `${label} summary`),
    });
  }
  pillars.sort((a, b) => PILLAR_IDS.indexOf(a.pillar) - PILLAR_IDS.indexOf(b.pillar));

  const nextSteps: NarrativeNextStep[] = [];
  for (const entry of list(input.nextSteps)) {
    const item = record(entry);
    const action = text(item.action, 700);
    const why = text(item.why, 1200);
    const goal = text(item.goal, 180);
    if (!action || !why) continue;
    const kind: NextStepKind = (NEXT_STEP_KINDS as readonly string[]).includes(String(item.kind))
      ? (item.kind as NextStepKind)
      : "discuss";
    if (nextSteps.length < NARRATIVE_LIMITS.nextSteps) {
      nextSteps.push({
        goal,
        action,
        why,
        kind,
        metricIds: metricIds(item.metricIds, `Next step: ${action.slice(0, 60)}`),
      });
    }
  }
  const consolidated = consolidateNextSteps(nextSteps, facts);
  nextSteps.length = 0;
  nextSteps.push(...consolidated);

  const gaps: Array<{ title: string; detail: string }> = [];
  for (const entry of list(input.gaps)) {
    const item = record(entry);
    const title = text(item.title, 140);
    const detail = text(item.detail, 500);
    if (title && detail && gaps.length < NARRATIVE_LIMITS.gaps) gaps.push({ title, detail });
  }

  return {
    narrative: {
      headline: text(input.headline, 240),
      overview: texts(input.overview, NARRATIVE_LIMITS.overview, 1100),
      strengths,
      priorities,
      pillars,
      connections,
      nextSteps,
      questions: texts(input.questions, NARRATIVE_LIMITS.questions, 300),
      gaps,
      clinicianSummary: text(input.clinicianSummary, 2400),
      limitations: texts(input.limitations, NARRATIVE_LIMITS.limitations, 400),
    },
    flags,
  };
}

/** True when the narrative has the parts a report cannot do without. */
export function narrativeIsUsable(narrative: WholeHealthNarrative): boolean {
  return Boolean(narrative.headline) && narrative.overview.length > 0 && narrative.pillars.length > 0;
}

/* ---------- Numbers ---------- */

/** A numeral, with an optional sign and decimals. Digits that are part of a name are skipped. */
const NUMERAL = /(?<![A-Za-z0-9.,])[-\u2212+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![A-Za-z0-9.,])[-\u2212+]?\d+(?:\.\d+)?/g;

export interface FoundNumber {
  raw: string;
  value: number;
  decimals: number;
}

/** Every numeral in a piece of text. "VO2", "B12" and "HbA1c" are names, not numbers. */
export function numbersIn(input: string): FoundNumber[] {
  const found: FoundNumber[] = [];
  for (const match of input.matchAll(NUMERAL)) {
    const raw = match[0];
    const normal = raw.replace(/,/g, "").replace("\u2212", "-").replace("+", "");
    const value = Number(normal);
    if (!Number.isFinite(value)) continue;
    const decimals = normal.includes(".") ? normal.length - normal.indexOf(".") - 1 : 0;
    found.push({ raw, value: Math.abs(value), decimals });
  }
  return found;
}

/** Small whole numbers are used for counting and for time, and are never a result. */
const FREE_INTEGER_MAX = 12;

export interface AllowedNumbers {
  /** Measurements: each result as shown, the one before it, their difference, and what was printed. */
  results: number[];
  /** Whole numbers that are not measurements: dates, the member's age and the counts. */
  counts: number[];
  /** Numbers the member wrote in their health background, such as an age in a family history. */
  stated: number[];
}

/**
 * Every number the narrative may state: each result as shown, the result before it, the plain
 * difference between the two, what the provider printed, dates, the member's age and the counts.
 * Pass `only` to keep the measurements to those results; dates and counts are always allowed.
 */
export function allowedNumbers(facts: WholeHealthFacts, only?: ReadonlySet<string>): AllowedNumbers {
  const results = new Set<number>();
  const counts = new Set<number>();
  const stated = new Set<number>();
  const add = (into: Set<number>, value: number | null | undefined) => {
    if (typeof value === "number" && Number.isFinite(value)) into.add(Math.abs(value));
  };
  const addText = (value: string | null | undefined) => {
    if (value) for (const found of numbersIn(value)) results.add(found.value);
  };
  const addDate = (value: string | null | undefined) => {
    if (!value) return;
    for (const part of value.split("-")) add(counts, Number(part));
  };

  for (const metric of Object.values(facts.metrics)) {
    addDate(metric.date);
    if (metric.previous) addDate(metric.previous.date);
    if (only && !only.has(metric.id)) continue;
    add(results, metric.value);
    addText(metric.display);
    addText(metric.printed);
    // Some units carry a number of their own, such as mL/min/1.73m².
    addText(metric.unit);
    if (metric.previous) {
      add(results, metric.previous.value);
      addText(metric.previous.display);
      add(results, metric.value - metric.previous.value);
    }
  }
  add(counts, facts.profile.ageYears);
  for (const value of Object.values(facts.counts)) add(counts, value);
  for (const pillar of facts.pillars) {
    for (const value of Object.values(pillar.counts)) add(counts, value);
  }
  for (const source of facts.sources) {
    add(counts, source.count);
    add(counts, source.readings);
    addDate(source.latestDate);
    addDate(source.earliestDate);
  }
  for (const report of facts.dexaReports ?? []) {
    addDate(report.scanDate);
    addText(report.summary);
    addText(report.nextSteps);
    for (const status of report.statuses) {
      addText(status.display);
      addText(status.unit);
    }
    for (const category of report.categories) {
      for (const paragraph of category.interpretation) addText(paragraph);
      for (const recommendation of category.recommendations) addText(recommendation);
    }
  }
  const { profile } = facts;
  const written = [
    profile.goals,
    profile.concerns,
    profile.occupation,
    profile.conditions.details,
    profile.medications.details,
    profile.allergies.details,
    profile.specialistCare.details,
    profile.familyHistory.details,
  ];
  for (const value of written) {
    if (value) for (const found of numbersIn(value)) stated.add(found.value);
  }
  // Package names such as Sanative 360 carry a number that is not a result.
  for (const offering of WHOLE_HEALTH_OFFERINGS) {
    for (const found of numbersIn(offering)) counts.add(found.value);
  }
  return { results: [...results], counts: [...counts], stated: [...stated] };
}

function round(value: number, decimals: number): number {
  const scale = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * scale) / scale;
}

/**
 * True when a written number is on file. A measurement may be written exactly or rounded to
 * fewer decimals. A number written with decimals is only ever compared with measurements, so
 * "2.0" cannot pass because there happen to be 2 blood tests on file.
 */
export function numberIsOnFile(found: FoundNumber, allowed: AllowedNumbers): boolean {
  if (found.decimals === 0 && found.value <= FREE_INTEGER_MAX) return true;
  for (const value of allowed.results) {
    if (Math.abs(value - found.value) < 1e-9) return true;
    if (Math.abs(round(value, found.decimals) - found.value) < 1e-9) return true;
  }
  if (allowed.stated.some((value) => Math.abs(value - found.value) < 1e-9)) return true;
  if (found.decimals > 0) return false;
  return allowed.counts.some((value) => Math.abs(value - found.value) < 1e-9);
}

/* ---------- Sources and wording ---------- */

/** How each source, and the measures that only come from it, are named in plain writing. */
const SOURCE_TERMS: Record<SourceKind, string> = {
  blood:
    "blood (?:test|result|panel|marker)s?|cholesterol|ldl|hdl|triglycerides?|blood sugar|glucose|hba1c|ferritin|iron (?:stores|levels?)|vitamin d|b12|thyroid|tsh|kidney (?:function|markers?)|liver (?:function|enzymes?|markers?)|testosterone",
  dexa: "dexa(?: scan)?|body composition scan|bone density(?: scan)?|bone mineral density|visceral fat|body fat|lean mass|muscle mass",
  vo2: "vo2(?: max)?(?: test)?(?: results?)?|cardio fitness test|aerobic (?:fitness|capacity)",
  vald: "force plates?|grip strength|strength (?:and balance )?test(?:ing|s)?(?: results?)?|balance test(?:ing|s)?",
};

/** Words that turn a mention of a source into a statement about what it found. */
const CLAIM =
  "show(?:s|ed|n)?|found|reveal(?:s|ed)?|indicat(?:e|es|ed)|suggest(?:s|ed)?|confirm(?:s|ed)?|came back|look(?:s|ed)?|(?:is|are|was|were|sits?|sat)\\s+(?:in|within|at|optimal|suboptimal|out of range|normal|good|great|excellent|healthy|strong|solid|fine|high|low|elevated|raised|above|below|well|\\d)";

/**
 * A sentence that says what a source found: "your DEXA scan shows", "your cholesterol is healthy".
 * Naming a test as a gap, or suggesting it, is not a claim and is left alone.
 */
const SOURCE_CLAIM = Object.fromEntries(
  (Object.keys(SOURCE_TERMS) as SourceKind[]).map((kind) => [
    kind,
    new RegExp(`\\b(?:${SOURCE_TERMS[kind]})\\b[^.;:!?]{0,50}?\\b(?:${CLAIM})`, "i"),
  ])
) as Record<SourceKind, RegExp>;

/** A sentence that talks about a test as missing or still to do is not a claim that it was done. */
const ABSENCE = /\b(no|not|without|isn'?t|aren'?t|haven'?t|hasn'?t|don'?t|doesn'?t|cannot|can'?t|missing|unknown|untested|yet|once|until|when|would|could|should|will|adding|add|consider|if you)\b/i;

const WORDING: ReadonlyArray<{ pattern: RegExp; detail: string; unless?: RegExp }> = [
  {
    pattern: /\bdiagnos(is|e|ed|es|tic)\b/i,
    unless: /\bnot (a |an )?diagnos|\bcannot diagnos|\bcan'?t diagnos|\bdoes not diagnos/i,
    detail: "Uses diagnosis wording. The report is general health information and must not diagnose.",
  },
  { pattern: /\bcure[sd]?\b|\bguarantee[sd]?\b|\breverse[sd]? (your )?(diabetes|disease)/i, detail: "Makes a promise about an outcome." },
  {
    pattern: /\b(start|stop|begin|cease|increase|reduce|lower|raise|change|switch)\b[^.]{0,40}\b(medication|medicine|dose|dosage|statin|metformin|thyroxine|insulin injection|prescription)\b/i,
    // "Nothing here is advice to start or stop a medicine" is a disclaimer, not advice.
    unless: /\b(nothing|not|never|cannot|does not|do not)\b[^.]{0,80}\badvice\b|\bas advice to\b/i,
    detail: "Reads as advice about a medicine. Medicine changes are for the treating practitioner.",
  },
  // An amount to take, such as "1000 IU". A concentration such as "1.2 mg/L" is a result, not a dose.
  // Amounts already stated on the attached DEXA report are checked separately.
  { pattern: /\b\d+(?:\.\d+)?\s?(mg|mcg|µg|ug|iu)\b(?!\s*\/)/i, detail: "States a dose. The report must not give doses." },
  { pattern: /\bworsen(s|ed|ing)?\b|\bdeteriorat|\bgetting worse\b/i, detail: 'Uses "worsening" wording. Say the result has moved further from the preferred range.' },
  { pattern: /\byour gp\b|\bsee a gp\b|\bgeneral practitioner\b/i, detail: "Hands the member off to a GP. House style keeps this to the Sanative practitioner review." },
  { pattern: /\b(health )?practitioner\b|\byour doctor\b/i, detail: "Asks the member to discuss a result with a practitioner. The Sanative team follows up." },
  { pattern: /\bmedicare\b|\btga\b|\bahpra\b|\bbulk.?bill/i, detail: "Mentions Medicare, the TGA or AHPRA. These claims are not made in reports." },
  { pattern: /\b(you have|you are|you'?re) (a )?(diabetic|pre-?diabetic|anaemic|anemic|obese|osteoporotic|hypothyroid|hyperthyroid)\b/i, detail: "Labels the member with a condition." },
  {
    pattern: /\b(you have|this is|consistent with|signs? of|(indicat|suggest|show|confirm|reveal)\w*|points? to) (that you have |you have )?(early |mild |likely |possible |type 2 )*(diabetes|pre-?diabetes|osteoporosis|osteopenia|sarcopenia|fatty liver|kidney disease|heart disease|cancer|hypothyroidism|hyperthyroidism|anaemia|anemia|insulin resistance)\b/i,
    unless: /\b(not|no|cannot|can'?t|doesn'?t|don'?t)\b[^.]{0,30}\b(indicat|suggest|show|confirm|reveal|point|sign)/i,
    detail: "States a condition as a finding.",
  },
  { pattern: /\b(rules? out|ruled out|no sign of|free of) (cancer|disease)\b/i, detail: "Says a result rules something out. Blood markers on file cannot do that." },
  { pattern: /\bhologic\b|\bmedix\b|\binmed\b|\bmeasureup\b|\bvo2 ?master\b|\bvald\b|\beverlab\b/i, detail: "Names a device maker or another company." },
  {
    pattern: /\bwhether the plan is working\b|\bif the plan is working\b|\bwe are not sure\b|\bwe're not sure\b|\bmay or may not\b|\btry this and see\b/i,
    detail: "Sounds unsure of the recommendation. State the plan in friendly, neutral language.",
  },
];

function sentences(input: string): string[] {
  return input.split(/(?<=[.!?])\s+|\n+/).filter((part) => part.trim().length > 0);
}

interface Block {
  where: string;
  text: string;
  /** Blocks that exist to talk about what is missing are not checked for missing sources. */
  aboutGaps?: boolean;
  /** The clinician summary may use clinical terms, so wording rules do not apply to it. */
  clinical?: boolean;
  /**
   * The results this block rests on. When set, a measurement in the text must come from one of
   * them, so a number cannot be borrowed from a different result. Blocks without citations
   * (the headline, the overview, questions) are checked against everything on file.
   */
  cites?: readonly string[];
}

function blocksOf(narrative: WholeHealthNarrative, facts: WholeHealthFacts): Block[] {
  const blocks: Block[] = [
    { where: "Headline", text: narrative.headline },
    ...narrative.overview.map((entry, index) => ({ where: `Overview, paragraph ${index + 1}`, text: entry })),
    ...narrative.strengths.map((entry) => ({ where: `Strengths: ${entry.title}`, text: `${entry.title}. ${entry.detail}`, cites: entry.metricIds })),
    ...narrative.priorities.map((entry) => ({ where: `Priorities: ${entry.title}`, text: `${entry.title}. ${entry.detail}`, cites: entry.metricIds })),
    ...narrative.connections.map((entry) => ({ where: `Connections: ${entry.title}`, text: `${entry.title}. ${entry.detail}`, cites: entry.metricIds })),
    ...narrative.nextSteps.map((entry) => ({
      where: `Next step: ${entry.action.slice(0, 60)}`,
      text: `${entry.goal}. ${entry.action}. ${entry.why}`,
      cites: entry.metricIds,
    })),
    ...narrative.questions.map((entry, index) => ({ where: `Question ${index + 1}`, text: entry })),
    ...narrative.gaps.map((entry) => ({ where: `Gap: ${entry.title}`, text: `${entry.title}. ${entry.detail}`, aboutGaps: true })),
    ...narrative.limitations.map((entry, index) => ({ where: `Limitation ${index + 1}`, text: entry, aboutGaps: true })),
    { where: "Clinician summary", text: narrative.clinicianSummary, clinical: true },
  ];
  for (const pillar of narrative.pillars) {
    const label = PILLARS.find((entry) => entry.id === pillar.pillar)?.label ?? pillar.pillar;
    // An area's own results count as cited: its summary is about them.
    const own = facts.pillars.find((entry) => entry.id === pillar.pillar)?.groups.flatMap((group) => group.metricIds) ?? [];
    const cites = [...own, ...pillar.metricIds];
    blocks.push({ where: `${label}: summary`, text: pillar.summary, cites });
    pillar.working.forEach((entry) => blocks.push({ where: `${label}: what is working`, text: entry, cites }));
    pillar.watch.forEach((entry) => blocks.push({ where: `${label}: what to watch`, text: entry, cites }));
  }
  return blocks.filter((block) => block.text.trim().length > 0);
}

function dexaReportText(report: NonNullable<WholeHealthFacts["dexaReports"]>[number]): string {
  return [
    report.summary,
    report.nextSteps,
    ...report.categories.flatMap((category) => [...category.interpretation, ...category.recommendations]),
  ].join(" ");
}

function doseAllowedByDexaReport(sentence: string, facts: WholeHealthFacts): boolean {
  const reports = facts.dexaReports ?? [];
  if (reports.length === 0) return false;
  const compact = (value: string) => value.replace(/,/g, "").replace(/\s+/g, "").toLowerCase();
  const doses = [...sentence.matchAll(/\b\d{1,3}(?:,\d{3})*(?:\.\d+)?\s?(?:mg|mcg|µg|ug|iu)\b(?!\s*\/)/gi)].map((match) =>
    compact(match[0])
  );
  if (doses.length === 0) return false;
  const latest = compact(dexaReportText(reports[0]));
  return doses.every((dose) => latest.includes(dose));
}

const ADVICE_AMOUNTS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*g(?:rams)?(?:\s+of)?\s+protein/gi, label: "protein" },
  { pattern: /(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*mg(?:\s+of)?\s+calcium/gi, label: "calcium" },
  { pattern: /(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*(?:iu|IU)(?:\s+of)?\s+vitamin\s*d/gi, label: "vitamin D" },
];

function dexaAdviceFlags(narrative: WholeHealthNarrative, facts: WholeHealthFacts): ReviewFlag[] {
  const latest = (facts.dexaReports ?? [])[0];
  if (!latest) return [];
  const reportText = dexaReportText(latest);
  const flags: ReviewFlag[] = [];
  for (const block of blocksOf(narrative, facts)) {
    if (block.clinical) continue;
    for (const rule of ADVICE_AMOUNTS) {
      for (const match of block.text.matchAll(rule.pattern)) {
        const amount = match[1].replace(/,/g, "");
        const reportCompact = reportText.replace(/,/g, "");
        if (new RegExp(`${amount}\\s*(?:g|mg|iu)`, "i").test(reportCompact)) continue;
        flags.push({
          kind: "wording",
          where: block.where,
          detail: `States a ${rule.label} amount (${amount}) that is not on the DEXA report attached to the ${latest.scanDate} scan.`,
        });
      }
    }
  }
  return flags;
}

/** Check a narrative against the facts. An empty list means nothing was found. */
export function verifyNarrative(narrative: WholeHealthNarrative, facts: WholeHealthFacts): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  const allowed = allowedNumbers(facts);
  const onFile = new Map(facts.sources.map((source) => [source.kind, source.onFile]));

  for (const block of blocksOf(narrative, facts)) {
    const found = numbersIn(block.text);
    const wrong = found.filter((entry) => !numberIsOnFile(entry, allowed));
    const unique = [...new Set(wrong.map((entry) => entry.raw))];
    if (unique.length > 0) {
      flags.push({
        kind: "number_not_on_file",
        where: block.where,
        detail: `States ${unique.slice(0, 6).join(", ")}, which ${unique.length === 1 ? "is" : "are"} not a result, date or count on file.`,
      });
    }
    if (block.cites) {
      // On file somewhere, but not among the results this block rests on: it may belong to a different result.
      const cited = allowedNumbers(facts, new Set(block.cites));
      const borrowed = found.filter((entry) => numberIsOnFile(entry, allowed) && !numberIsOnFile(entry, cited));
      const stray = [...new Set(borrowed.map((entry) => entry.raw))];
      if (stray.length > 0) {
        flags.push({
          kind: "number_not_cited",
          where: block.where,
          detail: `States ${stray.slice(0, 6).join(", ")}, which ${stray.length === 1 ? "is" : "are"} on file but ${stray.length === 1 ? "does" : "do"} not come from the results this part cites. Check ${stray.length === 1 ? "it belongs" : "they belong"} to the result ${stray.length === 1 ? "it is" : "they are"} attached to.`,
        });
      }
    }

    if (!block.aboutGaps) {
      for (const kind of Object.keys(SOURCE_CLAIM) as SourceKind[]) {
        if (onFile.get(kind)) continue;
        const claim = sentences(block.text).find((sentence) => SOURCE_CLAIM[kind].test(sentence) && !ABSENCE.test(sentence));
        if (claim) {
          flags.push({
            kind: "source_not_on_file",
            where: block.where,
            detail: `Describes a ${kind === "blood" ? "blood test" : kind === "dexa" ? "DEXA scan" : kind === "vo2" ? "VO2 max test" : "strength test"} result, but none is on file.`,
          });
        }
      }
    }

    if (!block.clinical) {
      for (const rule of WORDING) {
        const hit = sentences(block.text).find((sentence) => {
          if (!rule.pattern.test(sentence) || (rule.unless?.test(sentence) ?? false)) return false;
          if (rule.detail.startsWith("States a dose") && doseAllowedByDexaReport(sentence, facts)) return false;
          return true;
        });
        if (hit) flags.push({ kind: "wording", where: block.where, detail: rule.detail });
      }
    }
  }

  // A pillar with results that George said nothing about is worth a look.
  for (const pillar of facts.pillars) {
    const hasResults = pillar.groups.some((group) => group.metricIds.length > 0);
    if (hasResults && !narrative.pillars.some((entry) => entry.pillar === pillar.id)) {
      flags.push({ kind: "wording", where: `${pillar.label}: summary`, detail: "This area has results on file but no summary was written for it." });
    }
  }
  flags.push(...dexaAdviceFlags(narrative, facts));
  return flags;
}
