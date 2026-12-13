/**
 * Where a goal starts from.
 *
 * A goal's start value is the member's own result at the time the goal was
 * set. It used to be saved as 0 when a goal was created from the Goals page,
 * which made every progress bar measure from zero. These helpers decide the
 * start value in one place, both when a goal is created and when an older
 * goal with a 0 start is shown.
 */

export interface GoalResultPoint {
  value: number;
  testedAt: Date | string;
}

function isRealValue(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** A supplied 0 means "not known yet", never a measured result. */
function isMeasured(value: unknown): value is number {
  return isRealValue(value) && value !== 0;
}

function toTime(value: Date | string): number {
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(time) ? time : Number.NaN;
}

export interface GoalBaselineInput {
  /** Value sent by the caller, if any. */
  startValue?: number | null;
  currentValue?: number | null;
  /** The member's most recent result for this marker, if any. */
  latestResultValue?: number | null;
}

export interface GoalBaseline {
  startValue: number;
  currentValue: number;
}

/**
 * Start and current value for a new goal.
 *
 * A measured value from the caller wins. Otherwise the member's latest
 * result is used. 0 is only stored when there is no result at all.
 */
export function resolveGoalBaseline(input: GoalBaselineInput): GoalBaseline {
  const latest = isMeasured(input.latestResultValue) ? input.latestResultValue : null;
  const suppliedStart = isMeasured(input.startValue) ? input.startValue : null;
  const suppliedCurrent = isMeasured(input.currentValue) ? input.currentValue : null;

  const currentValue = suppliedCurrent ?? latest ?? suppliedStart ?? 0;
  const startValue = suppliedStart ?? suppliedCurrent ?? latest ?? 0;
  return { startValue, currentValue };
}

/**
 * The result a goal started from: the latest result on or before the day the
 * goal was set, otherwise the earliest result on file.
 */
export function findBaselineResult(
  results: GoalResultPoint[],
  goalStartDate: Date | string
): GoalResultPoint | null {
  const usable = results
    .filter((r) => isRealValue(r.value) && Number.isFinite(toTime(r.testedAt)))
    .sort((a, b) => toTime(a.testedAt) - toTime(b.testedAt));
  if (usable.length === 0) return null;

  const start = toTime(goalStartDate);
  if (Number.isFinite(start)) {
    // Results are dated by collection day, so allow the whole start day.
    const endOfStartDay = start + 24 * 60 * 60 * 1000;
    const onOrBefore = usable.filter((r) => toTime(r.testedAt) <= endOfStartDay);
    if (onOrBefore.length > 0) return onOrBefore[onOrBefore.length - 1];
  }
  return usable[0];
}

/**
 * Start value to show for a stored goal. A stored 0 is replaced by the
 * result the goal started from, when there is one. Nothing is written back.
 */
export function effectiveGoalStartValue(
  storedStartValue: number,
  results: GoalResultPoint[],
  goalStartDate: Date | string
): number {
  if (isMeasured(storedStartValue)) return storedStartValue;
  const baseline = findBaselineResult(results, goalStartDate);
  if (baseline && isMeasured(baseline.value)) return baseline.value;
  return isRealValue(storedStartValue) ? storedStartValue : 0;
}
