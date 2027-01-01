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
import { WHOLE_HEALTH_OFFERINGS } from "./offerings";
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
        description: "Leave this empty. The report does not include a How it connects section.",
      },
      nextSteps: {
        type: "array",
        items: {
          type: "object",
          properties: {
            goal: {
              type: "string",
              description:
                "The plain-English goal this step works toward, such as Restore your iron stores or Build lower-body strength. Clinical goals come first, then lifestyle goals. Include preventative goals in each group. For the retest step, use Keep track of the numbers.",
            },
            action: {
              type: "string",
              description:
                "The action-plan item that works toward the goal, in consumer language. Do not ask the member to book or arrange a consult. For food, eating or diet, write: Your Sanative care partner can arrange an in-club clinical referral. Book only one Doctor Consult. Put that same visit under each goal it serves. The first of those steps says: In your next Doctor Consult, your Sanative doctor will cover [this goal's topic]. Later goals say: The same Doctor Consult will also cover [this goal's topic]. For a retest, name the interval in months.",
            },
            why: {
              type: "string",
              description:
                "1 to 2 short sentences tying the goal to the results, in everyday words.",
            },
            kind: {
              type: "string",
              enum: [...NEXT_STEP_KINDS],
              description:
                "discuss: one clinical or medical intervention. Use this once for the Doctor Consult, and separately for a clinical test, a Sanative program, or precision supplements with no dose. habit: a lifestyle intervention (Nutrition Consult, or a Virgin Active Personal trainer for a precision physical wellness program). retest: when to measure a result again, with the interval in months. track: a simple record to keep while the plan runs.",
            },
            metricIds: metricIdsSchema,
          },
          required: ["goal", "action", "why", "kind", "metricIds"],
        },
        description: `Up to ${NARRATIVE_LIMITS.nextSteps} next steps. Clinical goals first, including preventative clinical goals, then lifestyle goals, including preventative lifestyle goals, then one retest. Book only one Doctor Consult, and place that same visit under each clinical goal it serves. Name a Sanative service, program or referral from SERVICES.`,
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
- Do not invent reference ranges, targets, cut-offs or thresholds as numbers. The page shows the range beside each result. You may repeat a target or amount that the attached DEXA report itself stated.
- Blood markers carry Sanative's status: Optimal, Suboptimal, Out of range or Unclassified. Use the status as given. Never upgrade or downgrade it.
- You may grade DEXA, VO2 max and strength and balance results. Use the status, percentile, band or printed label in FACTS. For DEXA, use the status and wording from the DEXA report attached to that same scan.
- DEXA advice must stay in line with the DEXA report attached to the same test. Use the summary, interpretation and recommendations from that scan's report. Do not invent a different DEXA plan, and do not use advice from a different scan date. If two scans are on file, advice for the latest scan comes from the latest report.
- When you turn DEXA advice into Next steps, keep the same priorities and amounts the attached report stated, and route them through SERVICES: resistance training to a Virgin Active Personal trainer, food and protein through an in-club clinical referral arranged by the Sanative care partner, and clinical review to the one Doctor Consult.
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
- Leave connections empty. Do not write a How it connects section.

VOICE.
- Write to the member as "you". Friendly, calm, neutral and specific. Short sentences. Australian spelling.
- State every recommendation as the plan. Do not use wording that sounds unsure of the advice, such as "whether the plan is working", "might help", "may or may not", "we are not sure", "hopefully" or "try this and see".
- Write for an average adult with no clinical training. Everyday words first, with the lab name in brackets once: "bad cholesterol (LDL)", "average blood sugar (HbA1c)", "kidney filter rate (eGFR)", "iron stores (ferritin)".
- Keep every paragraph to 1 or 2 short sentences. One idea per paragraph.
- Never repeat the same point in the overview, a priority, an area summary and a next step.
- No jargon. Never say "worsening" or "deteriorating": say the result has moved further from the preferred range.
- Never tell the member to discuss, raise or go through a result with their practitioner, doctor or GP. The Sanative team follows up. Next steps name the goal and the service or referral that fixes the issue.
- Do not ask the member to book, arrange or organise a consult. Your Sanative care partner arranges in-club clinical referrals.

SAFETY.
- General health information only. Do not diagnose, and do not name a condition as a finding or label the member with one.
- No advice to start, stop or change a medicine. No promises about outcomes.
- Do not invent a dose. You may repeat a food, protein, calcium or vitamin D amount that the DEXA report attached to that same scan already stated.
- Do not tell the member to see their GP, doctor or practitioner.
- Cancer screening area: the blood markers on file are not cancer tests. Never suggest a result raises, lowers or rules out cancer risk. You may note family history on file.
- Do not invent services that are not in SERVICES.
- Do not name device makers. Virgin Active may be named only when referring the member to a Personal trainer for a precision physical wellness program.
- If a result or source is missing, say that plainly. Do not hedge the recommendations.

NEXT STEPS. Identifying a problem is not enough. Set clinical goals, then lifestyle goals, then retest.
- Clinical goals come first. These address clinical issues, such as Restore your iron stores, and include preventative clinical goals such as cancer screening that fits age and background.
- Lifestyle goals come next. These address lifestyle issues, such as Lower blood sugar and improve cholesterol or Build lower-body strength, and include preventative lifestyle goals such as tracking energy while the plan runs.
- Keep iron treatment, inflammation and cancer screening as separate clinical goals. Never join those unrelated goals into one sentence.
- Link every goal to the action that works toward it. If two actions serve the same goal, repeat that same goal on both steps.
- Draw a health action plan from the issues you found. Put first things first. Cover blood results, the DEXA scan, physical assessment and frailty when those results are on file.
- After the clinical and lifestyle goals, add one retest step so the numbers can be tracked. Do not mix the retest in with the goals.
- Use only the services, programs and referrals listed in SERVICES. Do not invent a product, a price, or a dose. You may repeat an amount the attached DEXA report stated.
- Book only one Doctor Consult. That one visit can serve several goals. Write one next-step row for each of those goals. The first says: "In your next Doctor Consult, your Sanative doctor will cover [this goal's topic]." Each later goal that needs the same visit says: "The same Doctor Consult will also cover [this goal's topic]."
- If a clinical test is needed, name the test (for example a Sanative Health Check, DEXA scan, VO2 Max and Physical Assessment, or a further blood test in that area). The Doctor Consult is where that test is arranged. Do not add a second Doctor Consult for the test.
- If the issue is food, eating or diet, write: "Your Sanative care partner can arrange an in-club clinical referral." That referral is for a nutritional and dietary intervention with a Nutritional advisor. Do not write "Book a Nutrition Consult" or ask the member to arrange the consult.
- If the issue is physical, fitness, strength, balance or a workout, refer to a Virgin Active Personal trainer for a precision physical wellness program.
- A clinical or medical outcome may be: joining a Sanative program such as Sanative weight loss; further tests in a specific area; retesting; or precision supplements when a nutrient result is off. Never invent a supplement dose, and never tell the member to start, stop or change a medicine. You may repeat a calcium or vitamin D amount the attached DEXA report stated.
- A lifestyle outcome may be: a precision physical wellness program, or a nutritional and dietary intervention.
- Include one retest step that says how many months to wait, for example "Retest in 3 months" or "Retest in 6 months". Use 3 months when a result needs prompt review or is out of range. Use 6 months when the plan needs time to work. Name the markers to measure again. Do not add "to see whether the plan is working" or any similar phrase.
- Never tell the member to discuss, raise or go through a result with their practitioner, doctor or GP. The one allowed doctor sentence is the Doctor Consult summary: "In your next Doctor Consult, your Sanative doctor will cover ..."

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
    const source = metric.source === "dexa" ? " (from the DEXA report attached to this scan)" : "";
    parts.push(`status: ${STATUS_LABEL[metric.status]}${side}${source}${metric.promptReview ? " — NEEDS PROMPT REVIEW" : ""}`);
  } else if (metric.source === "blood") {
    parts.push("status: Unclassified");
  } else {
    parts.push("status: none on the range table; grade from the printed report, percentile or band");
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

  const dexaReports = facts.dexaReports ?? [];
  if (dexaReports.length > 0) {
    lines.push("", "DEXA REPORTS (each report is attached to one scan date; advice for a scan must follow that scan's report)");
    for (const report of dexaReports) {
      lines.push(`Scan ${report.scanDate}`);
      if (report.summary) lines.push(`  Summary: ${report.summary}`);
      if (report.nextSteps) lines.push(`  Next steps: ${report.nextSteps}`);
      for (const status of report.statuses) {
        lines.push(`  Status: ${status.label} ${status.display}${status.unit ? ` ${status.unit}` : ""} — ${status.status}`);
      }
      for (const category of report.categories) {
        lines.push(`  ${category.label}`);
        for (const paragraph of category.interpretation) lines.push(`    Interpretation: ${paragraph}`);
        for (const recommendation of category.recommendations) lines.push(`    Recommendation: ${recommendation}`);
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

  lines.push("", "SERVICES");
  for (const offering of WHOLE_HEALTH_OFFERINGS) lines.push(`- ${offering}`);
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
    await caller({
      system: WHOLE_HEALTH_SYSTEM,
      user: `FACTS\n${prompt}\n\nWrite the report. You may grade DEXA, VO2 max and strength results from FACTS. Keep any DEXA advice in line with the DEXA report attached to that same scan. Under Next steps, set clinical goals that address issues and preventative clinical goals, then lifestyle goals that address issues and preventative lifestyle goals, then say when to retest so the numbers can be tracked. Do not join iron, inflammation and cancer screening into one goal. Use SERVICES. Book only one Doctor Consult, and place that same visit under each clinical goal it serves. For food, eating or diet, write that the Sanative care partner can arrange an in-club clinical referral. Do not ask the member to book a Nutrition Consult. Include a retest interval in months. Keep the language friendly and neutral, and state the recommendations as the plan. Call ${TOOL_NAME} only.`,
    }),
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
