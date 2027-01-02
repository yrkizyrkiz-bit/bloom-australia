/**
 * Check-ups: the rounds of testing a package includes in one plan year, and
 * which of the member's results belong to each.
 *
 * Pure logic. Filing is worked out from what is on file, in date order, so it
 * needs no hook at the places results are published. A doctor's decision to
 * move one result is the only thing stored; it is passed in as an override.
 *
 * The database side lives in checkups-service.ts.
 */
import type { PlanTier } from "@/lib/portal/plan-level";

/** One kind of result. VO2 and VALD are tested in the same visit but published separately. */
export const CHECKUP_RESULT_KINDS = ["BLOOD", "DEXA", "VO2", "VALD"] as const;
export type CheckupResultKind = (typeof CHECKUP_RESULT_KINDS)[number];

export function isCheckupResultKind(value: unknown): value is CheckupResultKind {
  return typeof value === "string" && (CHECKUP_RESULT_KINDS as readonly string[]).includes(value);
}

/**
 * What each check-up of a package includes, in order.
 *  Health Check: one blood test.
 *  360: blood, DEXA, VO2 and strength; then a second blood test.
 *  360 plus: three blood tests, three DEXA scans, two VO2 and strength visits.
 */
export const CHECKUP_TEMPLATE: Record<PlanTier, readonly (readonly CheckupResultKind[])[]> = {
  HEALTH_CHECK: [["BLOOD"]],
  SANATIVE_360: [["BLOOD", "DEXA", "VO2", "VALD"], ["BLOOD"]],
  SANATIVE_360_PLUS: [
    ["BLOOD", "DEXA", "VO2", "VALD"],
    ["BLOOD", "DEXA", "VO2", "VALD"],
    ["BLOOD", "DEXA"],
  ],
};

/** A test done this many days before the plan year started still counts toward it. */
export const CHECKUP_LEAD_IN_DAYS = 45;

export const CHECKUP_KIND_LABEL: Record<CheckupResultKind, string> = {
  BLOOD: "Blood test",
  DEXA: "DEXA scan",
  VO2: "VO2 max test",
  VALD: "Strength and balance test",
};

export type CheckupResult = {
  kind: CheckupResultKind;
  id: string;
  /** Day of the test, YYYY-MM-DD. */
  dateKey: string;
  /** True for a test the member bought on its own, such as a blood retest. It never takes a plan slot by itself. */
  boughtSeparately?: boolean;
};

/** A doctor's decision about one result: put it in this check-up, or treat it as an extra. */
export type CheckupOverride = {
  kind: CheckupResultKind;
  resultId: string;
  target: number | "EXTRA";
};

export type CheckupPart = {
  kind: CheckupResultKind;
  label: string;
  result: CheckupResult | null;
  /** True when a doctor placed this result here. */
  moved: boolean;
};

export type CheckupState = "complete" | "in_progress" | "not_started";

export type Checkup = {
  number: number;
  total: number;
  /** "Check-up 1 of 2". */
  label: string;
  parts: CheckupPart[];
  state: CheckupState;
  /** The blood test's day when there is one, otherwise the earliest result's. Null when nothing is filed. */
  dateKey: string | null;
  /** Labels of what is still to come, for example ["DEXA scan"]. */
  waitingOn: string[];
};

export type ExtraResult = CheckupResult & {
  /** "Extra check-up" for a blood test, "Extra test" for anything else. */
  label: string;
  /** True when a doctor marked it as an extra. */
  moved: boolean;
};

export type Checkups = {
  planTier: PlanTier | null;
  checkups: Checkup[];
  extras: ExtraResult[];
  /** Results from before this plan year. They are not filed here. */
  earlierCount: number;
  /** The first check-up that is not complete, or null when all are, or there are none. */
  currentNumber: number | null;
};

function dayMs(dateKey: string): number {
  const ms = Date.parse(`${dateKey}T00:00:00.000Z`);
  return Number.isNaN(ms) ? Number.NaN : ms;
}

function byDateThenId(a: CheckupResult, b: CheckupResult): number {
  return a.dateKey === b.dateKey ? a.id.localeCompare(b.id) : a.dateKey.localeCompare(b.dateKey);
}

const keyOf = (kind: CheckupResultKind, id: string) => `${kind}|${id}`;

export function checkupLabel(number: number, total: number): string {
  return `Check-up ${number} of ${total}`;
}

function extraLabel(kind: CheckupResultKind): string {
  return kind === "BLOOD" ? "Extra check-up" : "Extra test";
}

/**
 * File a member's results into this plan year's check-ups.
 *
 *  1. Results from before the plan year (less a short lead-in) are counted as
 *     earlier and left out.
 *  2. A doctor's override is applied first, when it names a check-up that
 *     includes that kind of test and still has room for it.
 *  3. Every other result goes, oldest first, into the lowest-numbered check-up
 *     that still needs its kind. A test bought separately does not: it is an
 *     extra unless a doctor moves it in.
 *  4. Whatever is left is an extra.
 *
 * Because results are placed oldest first, a new result never moves an older
 * one to a different check-up.
 */
export function buildCheckups(input: {
  planTier: PlanTier | null;
  /** ISO time the plan year started. Null when unknown: then nothing counts as earlier. */
  periodStartedAt: string | null;
  results: readonly CheckupResult[];
  overrides?: readonly CheckupOverride[];
}): Checkups {
  const template = input.planTier ? CHECKUP_TEMPLATE[input.planTier] : [];
  const total = template.length;

  const startMs = input.periodStartedAt ? Date.parse(input.periodStartedAt) : Number.NaN;
  const cutoff = Number.isNaN(startMs) ? null : startMs - CHECKUP_LEAD_IN_DAYS * 24 * 60 * 60 * 1000;

  const seen = new Set<string>();
  const current: CheckupResult[] = [];
  let earlierCount = 0;
  for (const result of input.results) {
    const key = keyOf(result.kind, result.id);
    if (seen.has(key) || Number.isNaN(dayMs(result.dateKey))) continue;
    seen.add(key);
    if (cutoff !== null && dayMs(result.dateKey) < cutoff) earlierCount += 1;
    else current.push(result);
  }
  current.sort(byDateThenId);

  const slots: CheckupPart[][] = template.map((kinds) =>
    kinds.map((kind) => ({ kind, label: CHECKUP_KIND_LABEL[kind], result: null, moved: false }))
  );
  const openPart = (slotIndex: number, kind: CheckupResultKind): CheckupPart | null =>
    slots[slotIndex]?.find((part) => part.kind === kind && part.result === null) ?? null;

  const overrideFor = new Map<string, CheckupOverride["target"]>();
  for (const override of input.overrides ?? []) overrideFor.set(keyOf(override.kind, override.resultId), override.target);

  const placed = new Set<string>();
  const extras: ExtraResult[] = [];

  // Overrides first, oldest result first, so two moves into one check-up settle the same way every time.
  for (const result of current) {
    const key = keyOf(result.kind, result.id);
    const target = overrideFor.get(key);
    if (target === undefined) continue;
    if (target === "EXTRA") {
      extras.push({ ...result, label: extraLabel(result.kind), moved: true });
      placed.add(key);
      continue;
    }
    const part = Number.isInteger(target) ? openPart(target - 1, result.kind) : null;
    if (!part) continue; // The check-up does not include this test, or is already filled: fall back to the usual order.
    part.result = result;
    part.moved = true;
    placed.add(key);
  }

  for (const result of current) {
    const key = keyOf(result.kind, result.id);
    if (placed.has(key)) continue;
    let part: CheckupPart | null = null;
    if (!result.boughtSeparately) {
      for (let index = 0; index < slots.length && !part; index += 1) part = openPart(index, result.kind);
    }
    if (part) part.result = result;
    else extras.push({ ...result, label: extraLabel(result.kind), moved: false });
    placed.add(key);
  }

  const checkups: Checkup[] = slots.map((parts, index) => {
    const filed = parts.filter((part) => part.result !== null);
    const state: CheckupState =
      filed.length === parts.length ? "complete" : filed.length > 0 ? "in_progress" : "not_started";
    const blood = parts.find((part) => part.kind === "BLOOD")?.result ?? null;
    const earliest = filed
      .map((part) => part.result as CheckupResult)
      .sort(byDateThenId)[0];
    return {
      number: index + 1,
      total,
      label: checkupLabel(index + 1, total),
      parts,
      state,
      dateKey: blood?.dateKey ?? earliest?.dateKey ?? null,
      waitingOn: parts.filter((part) => part.result === null).map((part) => part.label),
    };
  });

  extras.sort(byDateThenId);
  return {
    planTier: input.planTier,
    checkups,
    extras,
    earlierCount,
    currentNumber: checkups.find((checkup) => checkup.state !== "complete")?.number ?? null,
  };
}

/** One line for the member about where their check-ups stand. Null when the package has none. */
export function checkupSummaryLine(value: Checkups | null | undefined): string | null {
  if (!value || value.checkups.length === 0) return null;
  const current = value.checkups.find((checkup) => checkup.number === value.currentNumber);
  if (!current) {
    return value.checkups.length === 1
      ? "Your check-up is complete."
      : `All ${value.checkups.length} check-ups this year are complete.`;
  }
  if (current.state === "not_started") return `${current.label}: not started yet.`;
  return `${current.label}: waiting on ${joinWords(current.waitingOn.map((label) => label.toLowerCase()))}.`;
}

function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** Where a doctor may move a result: any check-up that includes its kind, or the extras. */
export function moveTargets(value: Checkups, kind: CheckupResultKind): Array<number | "EXTRA"> {
  const numbers = value.checkups
    .filter((checkup) => checkup.parts.some((part) => part.kind === kind))
    .map((checkup) => checkup.number);
  return [...numbers, "EXTRA"];
}

/** Reads a move target from a request. Null when it is not one. */
export function parseMoveTarget(raw: unknown): number | "EXTRA" | null {
  if (raw === "EXTRA") return "EXTRA";
  const value = typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : raw;
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 3 ? value : null;
}
