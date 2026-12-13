/**
 * The member's current health background and declaration.
 *
 * Quiz rows are read once to prefill an empty record. They are never updated
 * from here, and a later edit in Settings does not flow back into a quiz.
 */

export const HEALTH_BACKGROUND_TABS = [
  "general",
  "health",
  "wearables",
  "billing",
  "notifications",
  "preferences",
] as const;

export type HealthBackgroundTab = (typeof HEALTH_BACKGROUND_TABS)[number];

export const DECLARATION_FIELDS = [
  "allergies",
  "conditions",
  "medications",
  "specialistCare",
  "familyHistory",
  "otherNames",
] as const;

export type DeclarationField = (typeof DECLARATION_FIELDS)[number];

export interface HealthBackgroundRecord {
  ethnicity: string | null;
  countryOfBirth: string | null;
  occupation: string | null;
  healthGoals: string | null;
  healthConcerns: string | null;
  allergies: boolean | null;
  allergiesDetails: string | null;
  conditions: boolean | null;
  conditionsDetails: string | null;
  medications: boolean | null;
  medicationsDetails: string | null;
  specialistCare: boolean | null;
  specialistCareDetails: string | null;
  familyHistory: boolean | null;
  familyHistoryDetails: string | null;
  otherNames: boolean | null;
  otherNamesDetails: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  emergencyRelation: string | null;
  prefilledFrom: string | null;
  completedAt: string | null;
}

export const EMPTY_HEALTH_BACKGROUND: HealthBackgroundRecord = {
  ethnicity: null,
  countryOfBirth: null,
  occupation: null,
  healthGoals: null,
  healthConcerns: null,
  allergies: null,
  allergiesDetails: null,
  conditions: null,
  conditionsDetails: null,
  medications: null,
  medicationsDetails: null,
  specialistCare: null,
  specialistCareDetails: null,
  familyHistory: null,
  familyHistoryDetails: null,
  otherNames: null,
  otherNamesDetails: null,
  emergencyName: null,
  emergencyPhone: null,
  emergencyRelation: null,
  prefilledFrom: null,
  completedAt: null,
};

const SHORT_MAX = 120;
const LONG_MAX = 2000;

const NONE_ANSWER =
  /^(none|no|n\/a|nil|none of these|none of these apply|none of the above|no medications|not applicable)$/i;
const YES_ANSWER = /^(yes|true)$/i;

const MOTIVATION_LABELS: Record<string, string> = {
  health: "Improve overall health",
  energy: "Have more energy",
  mobility: "Move more easily",
  confidence: "Feel more confident",
  chronic: "Manage a chronic condition",
  fertility: "Improve fertility",
  longevity: "Live longer for family",
  event: "Upcoming event or milestone",
};

const WM_CONDITION_KEYS = [
  "metabolicConditions",
  "digestiveConditions",
  "cardiovascularConditions",
  "mentalHealthConditions",
  "seriousConditions",
] as const;

export function parseHealthBackgroundTab(raw: string | null | undefined): HealthBackgroundTab {
  return HEALTH_BACKGROUND_TABS.includes(raw as HealthBackgroundTab)
    ? (raw as HealthBackgroundTab)
    : "general";
}

function clip(value: string, max: number): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length <= max ? trimmed : trimmed.slice(0, max).trim();
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function textList(value: unknown): string[] {
  if (typeof value === "string") {
    return value
      .split(/[;\n]/)
      .map((part) => part.trim())
      .filter(Boolean);
  }
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => (typeof item === "string" ? textList(item) : []));
}

function plainLabel(value: string): string {
  return MOTIVATION_LABELS[value] ?? value;
}

function declarationFrom(value: unknown): { answer: boolean | null; details: string | null } {
  const items = textList(value).map(plainLabel);
  if (items.length === 1 && YES_ANSWER.test(items[0])) return { answer: true, details: null };
  if (items.length === 1 && NONE_ANSWER.test(items[0])) return { answer: false, details: null };
  const kept = items.filter((item) => !NONE_ANSWER.test(item));
  if (kept.length > 0) return { answer: true, details: clip(kept.join("; "), LONG_MAX) };
  if (items.length > 0) return { answer: false, details: null };
  return { answer: null, details: null };
}

function firstText(record: Record<string, unknown> | null, keys: readonly string[]): string | null {
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return clip(plainLabel(value.trim()), LONG_MAX);
  }
  return null;
}

export interface PrefillSource {
  label: string;
  data: unknown;
}

export interface HealthBackgroundPrefill {
  record: HealthBackgroundRecord;
  /** Short source names, empty when nothing usable was found. */
  sources: string[];
}

/**
 * Copy overlapping answers out of quiz snapshots into a new background record.
 * Country of birth, occupation, specialist care, other names and emergency
 * contact are left empty: the quizzes do not collect them.
 */
export function buildHealthBackgroundPrefill(
  sources: readonly PrefillSource[]
): HealthBackgroundPrefill {
  const record: HealthBackgroundRecord = { ...EMPTY_HEALTH_BACKGROUND };
  const used: string[] = [];

  for (const source of sources) {
    const data = asRecord(source.data);
    if (!data) continue;
    let usedThis = false;

    if (!record.ethnicity) {
      const ethnicity = firstText(data, ["ethnicity"]);
      if (ethnicity && !NONE_ANSWER.test(ethnicity)) {
        record.ethnicity = clip(ethnicity, SHORT_MAX);
        usedThis = true;
      }
    }

    if (record.conditions === null) {
      const conditions = declarationFrom(WM_CONDITION_KEYS.flatMap((key) => textList(data[key])));
      const portalConditions = declarationFrom(data.medicalConditions ?? data.conditions);
      const chosen = conditions.answer !== null ? conditions : portalConditions;
      if (chosen.answer !== null) {
        record.conditions = chosen.answer;
        record.conditionsDetails = chosen.details;
        usedThis = true;
      }
    }

    if (record.medications === null) {
      const medications = declarationFrom(data.currentMedications ?? data.medications);
      if (medications.answer !== null) {
        record.medications = medications.answer;
        record.medicationsDetails = medications.details;
        usedThis = true;
      }
    }

    if (record.familyHistory === null) {
      const family = declarationFrom(data.familyHistory);
      if (family.answer !== null) {
        record.familyHistory = family.answer;
        record.familyHistoryDetails = family.details;
        usedThis = true;
      }
    }

    if (!record.healthGoals) {
      const goals = [
        ...textList(data.motivations).map(plainLabel),
        ...textList(data.otherGoals).map(plainLabel),
        ...textList(data.goals).map(plainLabel),
      ].filter((item) => item && !NONE_ANSWER.test(item));
      if (goals.length > 0) {
        record.healthGoals = clip([...new Set(goals)].join("; "), LONG_MAX);
        usedThis = true;
      }
    }

    if (!record.healthConcerns) {
      const concerns = textList(data.primaryGoal)
        .map(plainLabel)
        .filter((item) => item && !NONE_ANSWER.test(item) && !YES_ANSWER.test(item));
      if (concerns.length > 0) {
        record.healthConcerns = clip([...new Set(concerns)].join("; "), LONG_MAX);
        usedThis = true;
      }
    }

    if (usedThis) used.push(source.label);
  }

  record.prefilledFrom = used.length > 0 ? used.join(", ").slice(0, SHORT_MAX) : null;
  return { record, sources: used };
}

export function declarationProgress(record: HealthBackgroundRecord): {
  answered: number;
  total: number;
  complete: boolean;
} {
  const answered = DECLARATION_FIELDS.filter((field) => typeof record[field] === "boolean").length;
  return { answered, total: DECLARATION_FIELDS.length, complete: answered === DECLARATION_FIELDS.length };
}

export type HealthBackgroundPatchResult =
  | { ok: true; record: HealthBackgroundRecord }
  | { ok: false; error: string };

function optionalText(
  value: unknown,
  max: number,
  label: string
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined || value === "") return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, error: `${label} must be text` };
  const clipped = clip(value, max);
  return { ok: true, value: clipped || null };
}

function optionalBool(
  value: unknown,
  label: string
): { ok: true; value: boolean | null } | { ok: false; error: string } {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== "boolean") return { ok: false, error: `${label} must be yes or no` };
  return { ok: true, value };
}

/** Check a save from Settings. A "no" clears its details. */
export function parseHealthBackgroundPatch(body: unknown): HealthBackgroundPatchResult {
  const input = asRecord(body);
  if (!input) return { ok: false, error: "Nothing to save" };

  const record: HealthBackgroundRecord = { ...EMPTY_HEALTH_BACKGROUND };
  const shortFields = [
    ["ethnicity", "Ethnicity"],
    ["countryOfBirth", "Country of birth"],
    ["occupation", "Occupation"],
    ["emergencyName", "Emergency contact name"],
    ["emergencyPhone", "Emergency contact phone"],
    ["emergencyRelation", "Emergency contact relationship"],
  ] as const;
  for (const [key, label] of shortFields) {
    const parsed = optionalText(input[key], key === "emergencyPhone" ? 30 : SHORT_MAX, label);
    if (!parsed.ok) return parsed;
    record[key] = parsed.value;
  }
  for (const [key, label] of [
    ["healthGoals", "Health goals"],
    ["healthConcerns", "Health concerns"],
  ] as const) {
    const parsed = optionalText(input[key], LONG_MAX, label);
    if (!parsed.ok) return parsed;
    record[key] = parsed.value;
  }

  for (const field of DECLARATION_FIELDS) {
    const answer = optionalBool(input[field], field);
    if (!answer.ok) return answer;
    const details = optionalText(input[`${field}Details`], LONG_MAX, `${field} details`);
    if (!details.ok) return details;
    record[field] = answer.value;
    record[`${field}Details`] = answer.value === true ? details.value : null;
  }

  record.prefilledFrom = null;
  record.completedAt = declarationProgress(record).complete ? new Date(0).toISOString() : null;
  return { ok: true, record };
}

/** True when the editable answers differ. Prefill bookkeeping is ignored. */
export function healthBackgroundChanged(
  current: HealthBackgroundRecord,
  next: HealthBackgroundRecord
): boolean {
  const keys = Object.keys(EMPTY_HEALTH_BACKGROUND).filter(
    (key) => key !== "prefilledFrom" && key !== "completedAt"
  ) as (keyof HealthBackgroundRecord)[];
  return keys.some((key) => (current[key] ?? null) !== (next[key] ?? null));
}
