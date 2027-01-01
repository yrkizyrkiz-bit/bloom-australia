/**
 * Next steps that book the same Doctor Consult more than once read as if the member
 * needs several visits. This keeps one consult, groups clinical goals and lifestyle
 * goals, and ends with a retest so the numbers can be tracked.
 */
import type { NarrativeNextStep, WholeHealthFacts, WholeHealthNarrative } from "./types";

type NextStepInput = Omit<NarrativeNextStep, "goal"> & { goal?: string };

const DOCTOR_CONSULT = /\bdoctor consult\b/i;
const SAME_CONSULT = /\bsame doctor consult\b/i;
const NUTRITION_CONSULT = /\bnutrition consult\b|\bin-club clinical referral\b|\bnutritional and dietary\b/i;
const NUTRITION_BOOKING =
  /^(?:get|book|arrange|start with)\s+(?:a\s+)?nutrition consult(?:ation)?\b(?:\s+now)?(?:\s+(?:to|for))?\s*/i;
const BLOOD_SUGAR = /\bblood sugar\b|\bhba1c\b|\bglucose\b/i;
const CHOLESTEROL = /\bcholesterol\b|\bldl\b/i;
const LIFESTYLE_ACTION =
  /\bnutrition consult\b|\bin-club clinical referral\b|\bcare partner\b|\bpersonal trainer\b|\bphysical wellness program\b/i;
const CARE_PARTNER_REFERRAL = "Your Sanative care partner can arrange an in-club clinical referral";
const PREVENTATIVE =
  /\bscreening\b|\bfamily history\b|\bvo2\b|\bphysical assessment\b|\bnot (?:yet )?on file\b|\bmissing\b|\btrack\b/i;
const RETEST_MONTHS = /\b\d+\s+months?\b/i;
const UNSURE_PLAN =
  /\s*,?\s*(?:to see|to check|to find out)?\s*(?:whether|if)\s+the plan is working\b/gi;
const UNSURE_PLAN_GOAL = /\b(?:see |check )?(?:whether|if) the plan is working\b/i;
const BOOKING_PREFIX =
  /^(?:get|book|arrange|start with)\s+(?:a\s+)?doctor consult(?:ation)?\b(?:\s+now)?(?:\s+to)?\s*/i;

function isDoctorConsultStep(step: NextStepInput): boolean {
  return DOCTOR_CONSULT.test(step.action) && !SAME_CONSULT.test(step.action);
}

function consultTopic(step: NextStepInput): string {
  const stripped = step.action.replace(BOOKING_PREFIX, "").replace(/\.$/, "").trim();
  const topic = (stripped || step.why)
    .replace(/\s+[—-]\s+.*$/, "")
    .replace(/^(?:to\s+)?(?:address|review|discuss|cover|plan)\s+/i, "")
    .replace(/\s+and determine whether.*$/i, "")
    .replace(/\s+and plan any\s+/i, " and ")
    .replace(/\.$/, "")
    .trim();
  return topic;
}

function splitTopics(joined: string): string[] {
  return joined
    .split(/, and |, /)
    .map((topic) => topic.replace(/^and\s+/i, "").trim())
    .filter(Boolean);
}

function sentenceCase(value: string): string {
  const text = value.replace(/\.$/, "").trim();
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** One issue, one goal. Iron, inflammation and cancer screening stay apart. */
function goalForTopic(topic: string): string {
  const text = topic.toLowerCase();
  if (/\biron\b/.test(text)) return "Restore your iron stores";
  if (/\binflammation\b|\bcrp\b/.test(text)) return "Reduce your inflammation markers";
  if (/\bcancer\b|\bscreening\b|\bfamily history\b/.test(text)) {
    return "Complete cancer screening that fits your age and background";
  }
  if ((/\bblood sugar\b|\bhba1c\b|\bglucose\b/.test(text) && /\bcholesterol\b|\bldl\b/.test(text))) {
    return "Lower blood sugar and improve cholesterol";
  }
  if (/\bblood sugar\b|\bhba1c\b|\bglucose\b/.test(text)) return "Lower your blood sugar";
  if (/\bcholesterol\b|\bldl\b/.test(text)) return "Improve your cholesterol";
  const cleaned = topic.replace(/^your\s+/i, "").trim();
  return cleaned ? sentenceCase(cleaned) : "Get the clinical findings reviewed";
}

function lumpedGoal(goal: string): boolean {
  if (goal.includes(",")) return true;
  const issues = [/\biron\b/i, /\binflammation\b/i, /\bcancer\b|\bscreening\b|\bfamily history\b/i];
  return issues.filter((issue) => issue.test(goal)).length > 1;
}

function consultGoal(step: NextStepInput): string {
  const named = step.goal?.trim() ?? "";
  if (named && !lumpedGoal(named)) return named;
  const covered = coveredTopics(step.action);
  const topics = splitTopics(covered || consultTopic(step));
  return goalForTopic(topics[0] || consultTopic(step));
}

function consultAction(topic: string, first: boolean): string {
  return first
    ? `In your next Doctor Consult, your Sanative doctor will cover ${topic}.`
    : `The same Doctor Consult will also cover ${topic}.`;
}

function expandConsult(step: NextStepInput): NextStepInput[] {
  const covered = coveredTopics(step.action);
  const topics = covered ? splitTopics(covered) : [];
  if (topics.length <= 1) {
    const topic = topics[0] || consultTopic(step);
    return [
      {
        ...step,
        goal: consultGoal(step),
        action: /^in your next doctor consult\b/i.test(step.action) ? step.action : consultAction(topic, true),
        kind: "discuss",
      },
    ];
  }
  return topics.map((topic, index) => ({
    goal: goalForTopic(topic),
    action: consultAction(topic, index === 0),
    why: step.why,
    kind: "discuss" as const,
    metricIds: step.metricIds,
  }));
}

function mergeDoctorConsults(steps: readonly NextStepInput[]): NextStepInput[] {
  const consults = steps.filter(isDoctorConsultStep);
  if (consults.length === 0) return [...steps];

  const planned =
    consults.length === 1
      ? expandConsult(consults[0])
      : consults.map((step, index) => {
          const topic = consultTopic(step);
          return {
            ...step,
            goal: consultGoal({ ...step, action: topic }),
            action: consultAction(topic, index === 0),
            kind: "discuss" as const,
          };
        });

  const kept: NextStepInput[] = [];
  let placed = false;
  for (const step of steps) {
    if (!isDoctorConsultStep(step)) {
      kept.push(step);
      continue;
    }
    if (!placed) {
      kept.push(...planned);
      placed = true;
    }
  }
  return kept;
}

function retestMonths(step: NextStepInput, facts: WholeHealthFacts): number {
  const prompt = step.metricIds.some((id) => facts.metrics[id]?.promptReview);
  return prompt ? 3 : 6;
}

function withRetestMonths(step: NextStepInput, facts: WholeHealthFacts): NextStepInput {
  if (step.kind !== "retest" || RETEST_MONTHS.test(`${step.action} ${step.why}`)) return step;
  const months = retestMonths(step, facts);
  const action = RETEST_MONTHS.test(step.action)
    ? step.action
    : step.action
        .replace(/\s+at your next Sanative Health Check/i, ` in ${months} months`)
        .replace(/\.$/, "");
  return {
    ...step,
    action: RETEST_MONTHS.test(action) ? `${action}.` : `Retest in ${months} months. ${step.action}`,
  };
}

function plainSentence(value: string): string {
  const text = value.replace(UNSURE_PLAN, "").replace(/\s+\./g, ".").replace(/\s{2,}/g, " ").trim();
  if (!text) return text;
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** Retest copy stays definite: name the interval and the markers, without asking whether the plan will work. */
function withPlainRetest(step: NextStepInput): NextStepInput {
  if (step.kind !== "retest") return step;
  const goal = step.goal?.trim() ?? "";
  return {
    ...step,
    goal: !goal || UNSURE_PLAN_GOAL.test(goal) ? "Keep track of the numbers" : goal,
    action: plainSentence(step.action),
    why: plainSentence(step.why),
  };
}

/** The member is not asked to book a Nutrition Consult. The care partner arranges the in-club referral. */
function withCarePartnerNutrition(step: NextStepInput): NextStepInput {
  if (!/\bnutrition consult\b/i.test(step.action) && !NUTRITION_BOOKING.test(step.action)) return step;
  if (step.action.includes(CARE_PARTNER_REFERRAL)) return step;
  const rest = step.action
    .replace(NUTRITION_BOOKING, "")
    .replace(/\bnutrition consult(?:ation)?\b/gi, "")
    .replace(/^(?:to|for)\s+/i, "")
    .replace(/^get\s+/i, "")
    .replace(/\.$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const detail = rest.replace(/^(?:to|for)\s+/i, "").trim();
  return {
    ...step,
    action: detail ? `${CARE_PARTNER_REFERRAL} for ${detail}.` : `${CARE_PARTNER_REFERRAL}.`,
    kind: step.kind === "retest" || step.kind === "track" ? step.kind : "habit",
  };
}

function coveredTopics(action: string): string | null {
  const match = action.match(/will cover\s+(.+?)\.?$/i);
  return match?.[1]?.replace(/\.$/, "").trim() || null;
}

/** A short consumer-language goal when George, or an older draft, did not name one. */
export function inferNextStepGoal(step: NextStepInput): string {
  const named = step.goal?.trim();
  if (named && !lumpedGoal(named) && !(step.kind === "retest" && UNSURE_PLAN_GOAL.test(named))) return named;
  const text = `${step.action} ${step.why}`;
  if (step.kind === "retest") return "Keep track of the numbers";
  if (isDoctorConsultStep(step) || SAME_CONSULT.test(text)) {
    return consultGoal(step);
  }
  if (NUTRITION_CONSULT.test(text)) {
    if (BLOOD_SUGAR.test(text) && CHOLESTEROL.test(text)) return "Lower blood sugar and improve cholesterol";
    if (BLOOD_SUGAR.test(text)) return "Lower your blood sugar";
    if (CHOLESTEROL.test(text)) return "Improve your cholesterol";
    return /\biron\b|\bprotein\b/i.test(text) ? goalForTopic(text) : "Improve the results that food can change";
  }
  if (/\bpersonal trainer\b|\bphysical wellness program\b/i.test(text)) {
    return /\blower-body\b|\bleg\b|\bhip\b/i.test(text) ? "Build lower-body strength" : "Build strength, fitness or balance";
  }
  if (/\bvo2\b|\bphysical assessment\b/i.test(text)) return "Measure cardio fitness and complete the physical assessment";
  if (/\bdexa\b/i.test(text)) return "Complete the missing DEXA scan";
  if (step.kind === "track") {
    return /\benergy\b|\bhair\b/i.test(text) ? "Track energy and hair while the plan runs" : "Keep a simple record while the plan runs";
  }
  return step.action.replace(/\.$/, "").trim() || "Work toward the next health goal";
}

function withGoal(step: NextStepInput): NarrativeNextStep {
  return { ...step, goal: inferNextStepGoal(step) };
}

function retestLast(steps: readonly NarrativeNextStep[]): NarrativeNextStep[] {
  return [...steps.filter((step) => step.kind !== "retest"), ...steps.filter((step) => step.kind === "retest")];
}

/** One Doctor Consult, a retest interval in months, and a goal on every step. */
export function consolidateNextSteps(
  steps: readonly NextStepInput[],
  facts: WholeHealthFacts
): NarrativeNextStep[] {
  return retestLast(
    mergeDoctorConsults(steps).map((step) =>
      withGoal(withCarePartnerNutrition(withPlainRetest(withRetestMonths(step, facts))))
    )
  );
}

export function consolidateNarrativeNextSteps(
  narrative: WholeHealthNarrative,
  facts: WholeHealthFacts
): WholeHealthNarrative {
  return { ...narrative, nextSteps: consolidateNextSteps(narrative.nextSteps ?? [], facts) };
}

export interface NextStepGoalGroup {
  goal: string;
  steps: NarrativeNextStep[];
}

export interface NextStepGoalLane {
  issues: NextStepGoalGroup[];
  preventative: NextStepGoalGroup[];
}

function isLifestyleStep(step: NarrativeNextStep): boolean {
  return step.kind === "habit" || step.kind === "track" || LIFESTYLE_ACTION.test(step.action);
}

function isPreventativeStep(step: NarrativeNextStep): boolean {
  return step.kind === "track" || PREVENTATIVE.test(`${step.goal} ${step.action} ${step.why}`);
}

function addGoal(groups: NextStepGoalGroup[], step: NarrativeNextStep) {
  const existing = groups.find((group) => group.goal.toLowerCase() === step.goal.toLowerCase());
  if (existing) existing.steps.push(step);
  else groups.push({ goal: step.goal, steps: [step] });
}

/** Clinical goals, then lifestyle goals, then retest. Each lane keeps issues and preventative goals apart. */
export function groupNextSteps(steps: readonly NextStepInput[]): {
  clinical: NextStepGoalLane;
  lifestyle: NextStepGoalLane;
  retest: NarrativeNextStep[];
} {
  const clinical: NextStepGoalLane = { issues: [], preventative: [] };
  const lifestyle: NextStepGoalLane = { issues: [], preventative: [] };
  const retest: NarrativeNextStep[] = [];
  for (const step of steps) {
    const filled = withGoal(step);
    if (filled.kind === "retest") {
      retest.push(filled);
      continue;
    }
    const lane = isLifestyleStep(filled) ? lifestyle : clinical;
    addGoal(isPreventativeStep(filled) ? lane.preventative : lane.issues, filled);
  }
  return { clinical, lifestyle, retest };
}
