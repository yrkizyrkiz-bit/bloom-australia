/**
 * George's part of the Whole health report: the words.
 *
 * George is given the facts and nothing else, and must answer through one tool call so the
 * shape is fixed. What comes back is rebuilt field by field, checked against the facts, and,
 * if the check finds problems, sent back once to be corrected. Whatever remains is flagged
 * for the practitioner who reviews the draft. George never sets a number or a status.
 */
import Anthropic from "@anthropic-ai/sdk";
import { STATUS_LABEL } from "@/lib/biomarkers/status/vocabulary";
import { PILLARS } from "./pillars";
import { NARRATIVE_LIMITS, narrativeIsUsable, sanitizeNarrative, verifyNarrative } from "./verify";
import {
  NEXT_STEP_KINDS,
  PILLAR_IDS,
  type BackgroundItem,
  type ReviewFlag,
  type WholeHealthFacts,
  type WholeHealthMetric,
  type WholeHealthNarrative,
} from "./types";

export const WHOLE_HEALTH_MODEL =
  process.env.WHOLE_HEALTH_AI_MODEL ||
  process.env.HOLISTIC_HEALTH_AI_MODEL ||
  process.env.ANTHROPIC_MODEL ||
  "claude-sonnet-4-6";

const MAX_TOKENS = Number(process.env.WHOLE_HEALTH_AI_MAX_TOKENS || 12_000);
const TIMEOUT_MS = Number(process.env.WHOLE_HEALTH_AI_TIMEOUT_MS || 240_000);
const TOOL_NAME = "submit_whole_health_report";

const metricIdsSchema = {
  type: "array",
  items: { type: "string" },
  description: "Ids of the results this rests on, copied exactly from FACTS (for example blood:ldl_cholesterol).",
};

const pointSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "Short plain-language title, under 8 words." },
    detail: { type: "string", description: "1 to 2 short sentences in everyday words." },
    metricIds: metricIdsSchema,
  },
  required: ["title", "detail", "metricIds"],
};

export const WHOLE_HEALTH_TOOL = {
  name: TOOL_NAME,
  description: "Submit the complete narrative for the member's Whole health report.",
  input_schema: {
    type: "object",
    properties: {
      headline: {
        type: "string",
        description: "One sentence that sums up this person's overall picture, in plain language. No numbers.",
      },
      overview: {
        type: "array",
        items: { type: "string" },
        description: `2 to ${NARRATIVE_LIMITS.overview} very short paragraphs, each 1 to 2 sentences. The whole picture: what stands out, what is going well, and what matters most. Do not repeat the same point twice.`,
      },
      strengths: {
        type: "array",
        items: pointSchema,
        description: `Up to ${NARRATIVE_LIMITS.strengths} things that are going well, each resting on results on file.`,
      },
      priorities: {
        type: "array",
        items: {
          type: "object",
          properties: {
            ...pointSchema.properties,
            pillar: { type: "string", enum: [...PILLAR_IDS], description: "The area this priority sits in." },
          },
          required: ["title", "detail", "metricIds", "pillar"],
        },
        description: `Up to ${NARRATIVE_LIMITS.priorities} priorities, most important first. Any result marked NEEDS PROMPT REVIEW comes first.`,
      },
      pillars: {
        type: "array",
        items: {
          type: "object",
          properties: {
            pillar: { type: "string", enum: [...PILLAR_IDS] },
            summary: { type: "string", description: "2 short sentences on this area, written for a non-clinical reader. Do not repeat the overview." },
            working: {
              type: "array",
              items: { type: "string" },
              description: `Up to ${NARRATIVE_LIMITS.pillarPoints} one-sentence points on what is going well in this area.`,
            },
            watch: {
              type: "array",
              items: { type: "string" },
              description: `Up to ${NARRATIVE_LIMITS.pillarPoints} one-sentence points on what to keep an eye on in this area.`,
            },
            metricIds: metricIdsSchema,
          },
          required: ["pillar", "summary", "working", "watch", "metricIds"],
        },
        description: "One entry for every area that has results on file. For an area with no results, leave it out.",
      },
      connections: {
        type: "array",
        items: {
          type: "object",
          properties: {
            ...pointSchema.properties,
            pillars: {
              type: "array",
              items: { type: "string", enum: [...PILLAR_IDS] },
              description: "The two or more areas this connection joins.",
            },
          },
          required: ["title", "detail", "metricIds", "pillars"],
        },
        description: `Up to ${NARRATIVE_LIMITS.connections} links between areas, each resting on results from at least two areas. This is the heart of the report.`,
      },
      nextSteps: {
        type: "array",
        items: {
          type: "object",
          properties: {
            action: { type: "string", description: "One concrete thing, in one sentence." },
            why: { type: "string", description: "1 to 2 sentences tying it to their results." },
            kind: {
              type: "string",
              enum: [...NEXT_STEP_KINDS],
              description: "habit: an everyday change. discuss: a follow-up the Sanative team will cover. retest: a result worth measuring again. track: something to keep a record of.",
            },
            metricIds: metricIdsSchema,
          },
          required: ["action", "why", "kind", "metricIds"],
        },
        description: `Up to ${NARRATIVE_LIMITS.nextSteps} next steps, most useful first. Write them as goals and actions the Sanative team can recommend. Never tell the member to discuss anything with a practitioner.`,
      },
      questions: {
        type: "array",
        items: { type: "string" },
        description: "Leave this empty. The member report does not ask the member to bring questions to a practitioner.",
      },
      gaps: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            detail: { type: "string", description: "What is missing and what it would add to the picture." },
          },
          required: ["title", "detail"],
        },
        description: `Up to ${NARRATIVE_LIMITS.gaps} gaps: sources not on file, results not tested, or background not filled in.`,
      },
      clinicianSummary: {
        type: "string",
        description: "For the reviewing practitioner only. Concise clinical shorthand: key findings with values and dates, cross-domain patterns, background that bears on the results, and anything you were unsure of.",
      },
      limitations: {
        type: "array",
        items: { type: "string" },
        description: `Up to ${NARRATIVE_LIMITS.limitations} plain statements of what this report cannot tell the member.`,
      },
    },
    required: [
      "headline",
      "overview",
      "strengths",
      "priorities",
      "pillars",
      "connections",
      "nextSteps",
      "questions",
      "gaps",
      "clinicianSummary",
      "limitations",
    ],
  },
} as const;

export const WHOLE_HEALTH_SYSTEM = `You are George, Sanative's health guide. You are writing the narrative of a member's Whole health report: one document that brings their blood results, DEXA scan, VO2 max test, strength and balance testing and health background together. A Sanative health practitioner reviews your draft before the member sees it.

The page already shows every result, its range and its history. Your job is the part only you can do: say what the results mean together, in order of importance, for this person.

ACCURACY. These rules are absolute.
- Use only what is in FACTS. Never guess, assume or fill in a result.
- Every number you write must appear in FACTS exactly as shown. You may round to fewer decimals. The only sum you may do is the plain difference between a result and its previous result. No percentages, averages, scores or ratios of your own.
- Do not write reference ranges, targets, cut-offs or thresholds as numbers. The page shows the range beside each result.
- Blood markers carry Sanative's status: Optimal, Suboptimal, Out of range or Unclassified. Use the status as given. Never upgrade or downgrade it.
- DEXA, VO2 max and strength and balance numbers carry no Sanative status. Never grade them, and never call one high, low, good, poor or at risk on your own judgement. You may describe what the number measures, how it has changed since the previous one, and repeat what the provider's report printed, saying it is the provider's.
- That means you never write that a scan, fitness or strength number is strong, dense, solid, healthy, normal, good, excellent, poor, weak, high or low, and never that it sits in a healthy or normal range. Never credit a provider with a label, range or comparison that FACTS does not show as printed for that result. Say what was measured, and leave the judgement to the practitioner.
- Suggesting a test that is not on file is fine. Describing what it found, or how a measure from it looks, is not.
- Each point lists the metricIds it rests on, copied exactly from FACTS. Cite only results you actually discuss, and cite every result whose number you state: a number in a point must come from a result that point cites. In an area summary, a number must come from that area's own results or from one the summary cites.
- If a source is not on file, do not describe results from it. Name it as a gap instead.
- Results come from different dates. When you connect results taken more than a few months apart, say so.

WHOLE-PERSON THINKING. This is the point of the report.
- Connect areas wherever both sides are on file: where fat sits and how sugar and blood fats are handled; cardio fitness and heart markers; muscle, bone, vitamin D and hormones; iron, blood count and fitness; inflammation across areas; thyroid and metabolism.
- Make it personal with the health background. Tie priorities to the goals and concerns they gave. Where a condition, medicine or family history they listed bears on a result, note it plainly. Do not draw the conclusion yourself.
- Put first things first. Any result marked NEEDS PROMPT REVIEW leads the overview and the priorities.
- Be balanced. Say what is going well as clearly as what needs attention.
- Never repeat the same point in two places. Each area summary says something the overview did not.

VOICE.
- Write to the member as "you". Warm, calm, specific. Short sentences. Australian spelling.
- Write for an average adult with no clinical training. Everyday words first, with the lab name in brackets once: "bad cholesterol (LDL)", "average blood sugar (HbA1c)", "kidney filter rate (eGFR)", "iron stores (ferritin)".
- Keep every paragraph to 1 or 2 short sentences. One idea per paragraph.
- Never repeat the same point in the overview, a priority, an area summary and a next step.
- No jargon. Never say "worsening" or "deteriorating": say the result has moved further from the preferred range.
- Never tell the member to discuss, raise or go through a result with their practitioner, doctor or GP. The Sanative team follows up.

SAFETY.
- General health information only. Do not diagnose, and do not name a condition as a finding or label the member with one.
- No advice to start, stop or change a medicine. No doses of anything, including supplements. No promises about outcomes.
- Do not tell the member to see their GP, doctor or practitioner.
- Cancer screening area: the blood markers on file are not cancer tests. Never suggest a result raises, lowers or rules out cancer risk. You may note family history on file.
- End the useful outcome as goals and actions the Sanative team can recommend. Do not invent services that are not implied by the results.
- Do not name device makers or other companies.
- If something is uncertain, say so plainly.

The clinicianSummary field is the one place for concise clinical shorthand. It is never shown to the member.

Answer only by calling ${TOOL_NAME}.`;

function backgroundLine(label: string, item: BackgroundItem): string {
  if (item.answer === "unanswered") return `${label}: not answered`;
  if (item.answer === "no") return `${label}: none reported`;
  return `${label}: yes${item.details ? ` (${item.details})` : " (no details given)"}`;
}

function metricLine(metric: WholeHealthMetric): string {
  const parts = [`${metric.id} | ${metric.label}${metric.code ? ` (${metric.code})` : ""} | ${metric.display}${metric.unit ? ` ${metric.unit}` : ""}`];
  if (metric.status) {
    const side = metric.direction ? `, on the ${metric.direction} side` : "";
    parts.push(`status: ${STATUS_LABEL[metric.status]}${side}${metric.promptReview ? " — NEEDS PROMPT REVIEW" : ""}`);
  } else {
    parts.push("status: none (provider's number, not graded by Sanative)");
  }
  parts.push(`date: ${metric.date}`);
  if (metric.previous) parts.push(`previous: ${metric.previous.display} on ${metric.previous.date}`);
  if (metric.printed) parts.push(`printed: ${metric.printed}`);
  return parts.join(" | ");
}

/** The facts as George reads them: one line a result, then which results sit in which area. */
export function factsForPrompt(facts: WholeHealthFacts): string {
  const { profile } = facts;
  const lines: string[] = [];

  lines.push("PROFILE");
  lines.push(`Age: ${profile.ageYears ?? "not on file"}`);
  lines.push(`Sex: ${profile.sex ?? "not on file (male ranges were used for blood markers)"}`);
  if (!profile.backgroundOnFile) {
    lines.push("Health background: not filled in");
  } else {
    lines.push(`Ethnicity: ${profile.ethnicity ?? "not given"}`);
    lines.push(`Occupation: ${profile.occupation ?? "not given"}`);
    lines.push(`Health goals: ${profile.goals ?? "not given"}`);
    lines.push(`Health concerns: ${profile.concerns ?? "not given"}`);
    lines.push(backgroundLine("Current conditions", profile.conditions));
    lines.push(backgroundLine("Medicines", profile.medications));
    lines.push(backgroundLine("Allergies", profile.allergies));
    lines.push(backgroundLine("Specialist care", profile.specialistCare));
    lines.push(backgroundLine("Family history", profile.familyHistory));
  }

  lines.push("", "SOURCES");
  for (const source of facts.sources) {
    lines.push(
      source.onFile
        ? `${source.label}: on file. Latest ${source.latestDate}. ${source.count} on file${source.earliestDate && source.earliestDate !== source.latestDate ? `, earliest ${source.earliestDate}` : ""}. ${source.readings} results from the latest are in this report.`
        : `${source.label}: NOT ON FILE.`
    );
  }

  const { counts } = facts;
  lines.push(
    "",
    `BLOOD MARKER STATUS COUNTS (latest panel): ${counts.tested} tested; ${counts.optimal} Optimal, ${counts.suboptimal} Suboptimal, ${counts.outOfRange} Out of range, ${counts.unclassified} Unclassified. ${counts.promptReview} need prompt review.`
  );

  lines.push("", "RESULTS (id | name | value | status | date | previous | what the provider printed)");
  const listed = new Set<string>();
  for (const pillar of facts.pillars) {
    for (const group of pillar.groups) {
      for (const id of group.metricIds) {
        if (listed.has(id)) continue;
        listed.add(id);
        lines.push(metricLine(facts.metrics[id]));
      }
    }
  }

  lines.push("", "AREAS");
  for (const pillar of facts.pillars) {
    const def = PILLARS.find((entry) => entry.id === pillar.id);
    lines.push(`${pillar.label} [${pillar.id}]: ${def?.about ?? ""}`);
    if (pillar.missing.length > 0) lines.push(`  Missing: ${pillar.missing.join("; ")}`);
    for (const group of pillar.groups) {
      const ids = group.metricIds.length > 0 ? group.metricIds.join(", ") : "no results on file";
      lines.push(`  ${group.label}: ${ids}`);
      if (group.notTested.length > 0) lines.push(`    Not tested on the latest panel: ${group.notTested.join(", ")}`);
    }
  }
  return lines.join("\n");
}

export interface ModelCall {
  system: string;
  user: string;
}

/** Calls the model and returns the tool input. Swapped out in tests. */
export type ModelCaller = (call: ModelCall) => Promise<unknown>;

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("George took too long to write the report. Please try again.")), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const callClaude: ModelCaller = async ({ system, user }) => {
  const anthropic = new Anthropic();
  const message = await withTimeout(
    anthropic.messages.create({
      model: WHOLE_HEALTH_MODEL,
      max_tokens: MAX_TOKENS,
      temperature: 0.2,
      system,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tools: [WHOLE_HEALTH_TOOL as any],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tool_choice: { type: "tool", name: TOOL_NAME } as any,
      messages: [{ role: "user", content: user }],
    }),
    TIMEOUT_MS
  );
  if (message.stop_reason === "max_tokens") {
    throw new Error("The report was cut short before it was finished. Please try again.");
  }
  const toolUse = message.content.find((block) => block.type === "tool_use" && block.name === TOOL_NAME);
  if (!toolUse || toolUse.type !== "tool_use") {
    throw new Error("George did not return a report. Please try again.");
  }
  return toolUse.input;
};

/** Flags worth a second attempt. A missing citation is fixed by removing it, so it is not one. */
function fixable(flags: readonly ReviewFlag[]): ReviewFlag[] {
  return flags.filter((flag) => flag.kind !== "unknown_metric");
}

function repairRequest(facts: string, draft: WholeHealthNarrative, flags: readonly ReviewFlag[]): string {
  const problems = flags.map((flag, index) => `${index + 1}. ${flag.where}: ${flag.detail}`).join("\n");
  return `FACTS\n${facts}\n\nYOUR DRAFT\n${JSON.stringify(draft)}\n\nAn automatic check of your draft against FACTS found these problems:\n${problems}\n\nSubmit the full report again with each problem fixed. Keep everything that was right. Where a number is not in FACTS, take it out or replace it with the number that is. Where a number does not come from the results a point cites, correct the number or cite the result it comes from. Do not add anything new that is not in FACTS.`;
}

export interface NarrativeResult {
  narrative: WholeHealthNarrative;
  flags: ReviewFlag[];
  /** True when the first draft was sent back for correction. */
  repaired: boolean;
}

/**
 * Write the narrative for a set of facts. One draft, checked, and at most one correction.
 * Throws when the model returns nothing usable, so a broken draft is never stored.
 */
export async function generateNarrative(
  facts: WholeHealthFacts,
  caller: ModelCaller = callClaude
): Promise<NarrativeResult> {
  const prompt = factsForPrompt(facts);
  const first = sanitizeNarrative(
    await caller({ system: WHOLE_HEALTH_SYSTEM, user: `FACTS\n${prompt}\n\nWrite the report. Call ${TOOL_NAME} only.` }),
    facts
  );
  if (!narrativeIsUsable(first.narrative)) {
    throw new Error("George's report came back incomplete. Please try again.");
  }
  const firstFlags = [...first.flags, ...verifyNarrative(first.narrative, facts)];
  const toFix = fixable(firstFlags);
  if (toFix.length === 0) return { narrative: first.narrative, flags: firstFlags, repaired: false };

  try {
    const second = sanitizeNarrative(
      await caller({ system: WHOLE_HEALTH_SYSTEM, user: repairRequest(prompt, first.narrative, toFix) }),
      facts
    );
    if (narrativeIsUsable(second.narrative)) {
      const secondFlags = [...second.flags, ...verifyNarrative(second.narrative, facts)];
      if (fixable(secondFlags).length < toFix.length) {
        return { narrative: second.narrative, flags: secondFlags, repaired: true };
      }
    }
  } catch (error) {
    // The first draft is still a full report. Keep it, with its flags, for the reviewer.
    console.warn("[whole-health] correction pass failed", error instanceof Error ? error.message : error);
  }
  return { narrative: first.narrative, flags: firstFlags, repaired: false };
}
