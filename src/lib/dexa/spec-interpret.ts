import { readFileSync } from "fs";
import { join } from "path";
import Anthropic from "@anthropic-ai/sdk";
import { DEXA_INTERPRET_MODEL } from "./interpret";
import { DEXA_SPEC_CATEGORY_LABEL, DEXA_SPEC_CATEGORY_ORDER } from "./spec-catalogue";
import { fallbackDexaNarrative } from "./spec-copy";
import {
  bloodTestsForMember,
  familyConditionFacts,
  limbPairFacts,
  missingHistoryCoverageError,
  narrativeQualityError,
  presentDexaNarrative,
  practitionerRole,
} from "./spec-facts";
import {
  limbDifferenceNumbers,
  mustCiteMetrics,
  narrativeCoverageError,
  narrativeExtraNumbers,
  narrativeShapeError,
  supplyMissingFacts,
  unmatchedNarrativeNumbers,
} from "./spec-verify";
import type {
  DexaSpecCategory,
  DexaSpecMemberContext,
  DexaSpecMetric,
  DexaSpecNarrative,
  DexaSpecTargets,
} from "./spec-types";

export const DEXA_SPEC_PROMPT_VERSION = "interpret-v8";

const TOOL_NAME = "submit_dexa_analysis";
const DRAFT_ATTEMPTS = 3;

const CATEGORY_KEY_ALIASES: Record<string, DexaSpecCategory> = {
  muscle_longevity: "muscle_longevity",
  muscle_mass_longevity: "muscle_longevity",
  "muscle mass & longevity": "muscle_longevity",
  "muscle mass and longevity": "muscle_longevity",
  metabolic_health: "metabolic_health",
  "metabolic health": "metabolic_health",
  bone_health: "bone_health",
  "bone health": "bone_health",
};

function promptText(): string {
  const candidates = [
    join(process.cwd(), "src/lib/dexa/prompts/interpret-v1.md"),
    join(process.cwd(), "interpret-v1.md"),
  ];
  for (const path of candidates) {
    try {
      return readFileSync(path, "utf8");
    } catch {
      // Background functions may start with a different working directory.
    }
  }
  throw new Error("The DEXA interpretation prompt is missing.");
}

function cleanLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function categoryKey(value: unknown): DexaSpecCategory | null {
  if (typeof value !== "string") return null;
  return CATEGORY_KEY_ALIASES[value.trim().toLowerCase()] ?? null;
}

function asNarrative(input: unknown): DexaSpecNarrative | null {
  if (!input || typeof input !== "object") return null;
  const row = input as Record<string, unknown>;
  if (typeof row.overall_summary !== "string" || !Array.isArray(row.categories)) {
    return null;
  }
  const byKey = new Map<DexaSpecCategory, DexaSpecNarrative["categories"][number]>();
  for (const item of row.categories) {
    if (!item || typeof item !== "object") continue;
    const category = item as Record<string, unknown>;
    const key = categoryKey(category.key);
    if (!key || byKey.has(key)) continue;
    const interpretation = Array.isArray(category.interpretation)
      ? category.interpretation.filter((part) => typeof part === "string").map(cleanLine).filter(Boolean)
      : [];
    const recommendations = Array.isArray(category.recommendations)
      ? category.recommendations.filter((part) => typeof part === "string").map(cleanLine).filter(Boolean)
      : [];
    if (interpretation.length < 2) continue;
    byKey.set(key, {
      key,
      label: DEXA_SPEC_CATEGORY_LABEL[key],
      metricKeys: [],
      interpretation: [interpretation[0], interpretation[1]],
      recommendations,
    });
  }
  const categories = DEXA_SPEC_CATEGORY_ORDER.flatMap((key) => {
    const category = byKey.get(key);
    return category ? [category] : [];
  });
  if (categories.length !== 3) return null;
  return {
    overallSummary: cleanLine(row.overall_summary),
    nextSteps: typeof row.next_steps === "string" ? cleanLine(row.next_steps) : "",
    categories,
  };
}

export async function draftDexaNarrative(input: {
  metrics: DexaSpecMetric[];
  context: DexaSpecMemberContext;
  targets: DexaSpecTargets;
  ignoreMissingHistory?: boolean;
}): Promise<{ narrative: DexaSpecNarrative; model: string | null; tokens: { input: number; output: number } | null; fallback: boolean }> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return {
      narrative: presentDexaNarrative(fallbackDexaNarrative(input.metrics, input.context, input.targets), input.metrics, input.context, input.targets),
      model: null,
      tokens: null,
      fallback: true,
    };
  }

  const anthropic = new Anthropic();
  const facts = {
    metrics: input.metrics.map((metric) => ({
      key: metric.key,
      label: metric.label,
      value: metric.value,
      display: metric.display,
      unit: metric.unit,
      status: metric.status,
      optimalRange: metric.segments.find((segment) => segment.status === "optimal") ?? null,
    })),
    mustDiscuss: mustCiteMetrics(input.metrics).map((metric) => ({
      key: metric.key,
      label: metric.label,
      status: metric.status,
    })),
    limbDifferencesKg: limbDifferenceNumbers(input.metrics),
    limbFacts: limbPairFacts(input.metrics, input.targets.limbAsymmetryNormalPct).map((fact) => ({
      part: fact.part,
      leftKg: fact.leftKg,
      rightKg: fact.rightKg,
      sideCarryingLessLeanMass: fact.lowerSide,
      gapKg: fact.gapKg,
      gapPctOfLarger: fact.gapPctOfLarger,
      withinNormalRange: fact.withinNormalRange,
      normalRangePct: fact.normalRangePct,
    })),
    familyHistoryBySection: familyConditionFacts(input.context.familyHistory),
    bloodTests: {
      muscle: bloodTestsForMember(input.context.sex)
        .filter((test) => test.section === "muscle_longevity")
        .map((test) => test.label),
      metabolic: bloodTestsForMember(input.context.sex)
        .filter((test) => test.section === "metabolic_health")
        .map((test) => test.label),
    },
    practitionerRole: practitionerRole(input.context),
    historyOnFile: {
      goals: input.context.healthGoals,
      concerns: input.context.healthConcerns,
      conditions: input.context.conditionsAnswered === false ? "None recorded" : input.context.conditions,
      medications: input.context.medicationsAnswered === false ? "None recorded" : input.context.medications,
      specialistCare: input.context.specialistCareAnswered === false ? "None recorded" : input.context.specialistCare,
      familyHistory: input.context.familyHistoryAnswered === false ? "None recorded" : input.context.familyHistory,
    },
    ffmiDefinition: "FFMI is fat-free mass divided by height squared. Fat-free mass is lean mass plus bone mineral.",
    member: input.context,
    targets: input.targets,
  };

  const call = async (correction?: string) => {
    const message = await anthropic.messages.create({
      model: DEXA_INTERPRET_MODEL,
      max_tokens: 4000,
      temperature: 0.2,
      system: promptText(),
      tools: [{
        name: TOOL_NAME,
        description: "Submit the DEXA analysis draft with four or five clinically grounded recommendations in each category.",
        input_schema: {
          type: "object",
          properties: {
            overall_summary: { type: "string" },
            next_steps: { type: "string" },
            categories: {
              type: "array",
              minItems: 3,
              maxItems: 3,
              items: {
                type: "object",
                properties: {
                  key: { type: "string", enum: ["muscle_longevity", "metabolic_health", "bone_health"] },
                  interpretation: { type: "array", minItems: 2, maxItems: 2, items: { type: "string" } },
                  recommendations: { type: "array", minItems: 4, maxItems: 5, items: { type: "string" } },
                },
                required: ["key", "interpretation", "recommendations"],
              },
            },
          },
          required: ["overall_summary", "categories", "next_steps"],
        },
      }],
      tool_choice: { type: "tool", name: TOOL_NAME },
      messages: [{ role: "user", content: JSON.stringify(correction ? { ...facts, correction } : facts) }],
    });
    const tool = message.content.find((block) => block.type === "tool_use" && block.name === TOOL_NAME);
    if (!tool || tool.type !== "tool_use") throw new Error("The draft was not returned.");
    return { narrative: asNarrative(tool.input), usage: message.usage };
  };

  const extras = narrativeExtraNumbers(input.metrics, input.targets);
  const draftError = (narrative: DexaSpecNarrative | null): string | null => {
    if (!narrative) return "The draft did not match the required shape.";
    return (
      narrativeShapeError(narrative) ??
      narrativeCoverageError(narrative, input.metrics, input.context, input.targets, {
        ignoreMissingHistory: input.ignoreMissingHistory,
      }) ??
      (() => {
        const unmatched = unmatchedNarrativeNumbers(narrative, input.metrics, extras, {
          ageYears: input.context.ageYears,
        });
        return unmatched.length ? `The draft used numbers that are not on the scan: ${unmatched.join(", ")}` : null;
      })()
    );
  };

  try {
    let result = await call();
    if (result.narrative && !narrativeShapeError(result.narrative)) {
      result = {
        ...result,
        narrative: presentDexaNarrative(
          supplyMissingFacts(result.narrative, input.metrics, input.context, input.targets),
          input.metrics,
          input.context,
          input.targets
        ),
      };
    }
    let problem = draftError(result.narrative);
    for (let attempt = 1; attempt < DRAFT_ATTEMPTS && problem; attempt++) {
      result = await call(`The previous draft missed required scan data. ${problem} Rewrite the full draft and discuss every mustDiscuss finding, computed limb fact, and relevant history item.`);
      if (result.narrative && !narrativeShapeError(result.narrative)) {
        result = {
          ...result,
          narrative: presentDexaNarrative(
            supplyMissingFacts(result.narrative, input.metrics, input.context, input.targets),
            input.metrics,
            input.context,
            input.targets
          ),
        };
      }
      problem = draftError(result.narrative);
    }
    if (!result.narrative) throw new Error("The draft did not match the required shape.");
    if (
      problem &&
      narrativeQualityError(result.narrative, input.metrics) !== problem &&
      !missingHistoryCoverageError(problem)
    ) {
      throw new Error(problem);
    }
    return {
      narrative: result.narrative,
      model: DEXA_INTERPRET_MODEL,
      tokens: { input: result.usage?.input_tokens ?? 0, output: result.usage?.output_tokens ?? 0 },
      fallback: false,
    };
  } catch (error) {
    if (process.env.ANTHROPIC_API_KEY) {
      throw error instanceof Error ? error : new Error("The draft could not be written.");
    }
    return {
      narrative: presentDexaNarrative(fallbackDexaNarrative(input.metrics, input.context, input.targets), input.metrics, input.context, input.targets),
      model: null,
      tokens: null,
      fallback: true,
    };
  }
}
