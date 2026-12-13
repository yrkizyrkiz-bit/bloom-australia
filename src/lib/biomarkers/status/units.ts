/**
 * Unit normalisation. Ranges are stored in one canonical Australian SI unit
 * per marker, so a result must be in that unit before it is compared.
 *
 * Stored results carry no unit, so an alternative unit is only recognised
 * when its plausible values cannot overlap the canonical unit's. Every rule
 * here needs clinical sign-off before release.
 */

export interface AlternativeUnit {
  unit: string;
  /** Multiply by this to reach the canonical unit. */
  factor: number;
  /** Inclusive window of values that can only be this unit. */
  detectMin: number;
  detectMax: number;
}

export interface UnitRule {
  canonicalUnit: string;
  alternatives: AlternativeUnit[];
  note: string;
}

export const UNIT_RULES: Readonly<Record<string, UnitRule>> = {
  hematocrit: {
    canonicalUnit: "L/L",
    alternatives: [
      // A volume fraction is never above 1; a percentage is never below 10 in a living adult.
      { unit: "%", factor: 0.01, detectMin: 10, detectMax: 100 },
    ],
    note: "Labs report haematocrit as a fraction (0.45 L/L) or a percentage (45%).",
  },
};

export interface NormalisedValue {
  value: number;
  rawValue: number;
  converted: boolean;
  fromUnit: string | null;
  canonicalUnit: string | null;
}

const round = (value: number, places = 4) => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

/** Convert a stored value to the marker's canonical unit when it is unambiguously in another unit. */
export function normaliseMarkerValue(biomarkerId: string, rawValue: number): NormalisedValue {
  const rule = UNIT_RULES[biomarkerId];
  const base: NormalisedValue = {
    value: rawValue,
    rawValue,
    converted: false,
    fromUnit: null,
    canonicalUnit: rule?.canonicalUnit ?? null,
  };
  if (!rule || typeof rawValue !== "number" || !Number.isFinite(rawValue)) return base;

  for (const alternative of rule.alternatives) {
    if (rawValue >= alternative.detectMin && rawValue <= alternative.detectMax) {
      return {
        ...base,
        value: round(rawValue * alternative.factor),
        converted: true,
        fromUnit: alternative.unit,
      };
    }
  }
  return base;
}
