const IRON_MARKERS = new Set(["ferritin", "iron", "transferrin_saturation"]);
const CHOLESTEROL_MARKERS = new Set([
  "total_cholesterol",
  "ldl_cholesterol",
  "ldl",
  "non_hdl_cholesterol",
  "cholesterol",
]);
const GLUCOSE_MARKERS = new Set(["estimated_average_glucose", "hba1c", "fasting_glucose", "glucose"]);

function formatDelta(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 10) / 10);
}

function subjectFor(biomarkerId: string, name: string): string {
  if (IRON_MARKERS.has(biomarkerId)) return "iron level";
  if (CHOLESTEROL_MARKERS.has(biomarkerId)) return "cholesterol";
  if (GLUCOSE_MARKERS.has(biomarkerId)) return "average glucose";
  return name.trim() || "this marker";
}

/** Default Home sentence for a biomarker goal, for example "Improve iron level". */
export function defaultGoalPlainEnglish(input: {
  biomarkerId: string;
  name: string;
  currentValue: number;
  targetValue: number;
  unit?: string | null;
}): string {
  const subject = subjectFor(input.biomarkerId, input.name);
  const delta = Math.abs(input.targetValue - input.currentValue);
  const unit = input.unit?.trim() ? ` ${input.unit.trim()}` : "";
  if (input.targetValue > input.currentValue) {
    return `Improve ${subject}`;
  }
  if (input.targetValue < input.currentValue) {
    return delta > 0 ? `Reduce ${subject} by ${formatDelta(delta)}${unit}` : `Reduce ${subject}`;
  }
  return `Keep ${subject} at ${formatDelta(input.targetValue)}${unit}`;
}

export function goalPlainEnglishText(
  stored: string | null | undefined,
  fallback: Parameters<typeof defaultGoalPlainEnglish>[0]
): string {
  const text = stored?.trim();
  return text || defaultGoalPlainEnglish(fallback);
}
