/**
 * George's DEXA reading: narrates pre-computed grades. Never invents statuses
 * or diagnoses osteoporosis / sarcopenia / obesity.
 */
import Anthropic from "@anthropic-ai/sdk";
import { DEXA_CATEGORIES } from "./reference";
import { factsForPrompt } from "./interpret-facts";
import type { DexaFacts, DexaNarrative, DexaReviewFlag } from "./interpret-types";
import {
  fixableDexaFlags,
  narrativeIsUsable,
  sanitizeDexaNarrative,
  verifyDexaNarrative,
} from "./interpret-verify";

export const DEXA_INTERPRET_MODEL =
  process.env.DEXA_AI_MODEL ||
  process.env.WHOLE_HEALTH_AI_MODEL ||
  process.env.ANTHROPIC_MODEL ||
  "claude-sonnet-4-6";

const MAX_TOKENS = Number(process.env.DEXA_AI_MAX_TOKENS || 6_000);
const TIMEOUT_MS = Number(process.env.DEXA_AI_TIMEOUT_MS || 120_000);
const TOOL_NAME = "submit_dexa_reading";

const categoryEnum = ["overview", ...DEXA_CATEGORIES.map((c) => c.id), "raise"] as const;

export const DEXA_INTERPRET_TOOL = {
  name: TOOL_NAME,
  description: "Submit George's reading of this DEXA scan for the member.",
  input_schema: {
    type: "object",
    properties: {
      headline: {
        type: "string",
        description: "One plain-language sentence. No numbers. No diagnosis.",
      },
      sections: {
        type: "array",
        items: {
          type: "object",
          properties: {
            category: { type: "string", enum: [...categoryEnum] },
            title: { type: "string" },
            body: {
              type: "string",
              description: "2 to 5 sentences. Only FACTS numbers. Restate statuses; never invent them.",
            },
            metricIds: {
              type: "array",
              items: { type: "string" },
              description: "Ids copied from FACTS that this section rests on.",
            },
          },
          required: ["category", "title", "body", "metricIds"],
        },
      },
      raise: {
        type: "array",
        items: { type: "string" },
        description: "Up to 6 short points worth raising with a practitioner, each grounded in FACTS.",
      },
      limitations: {
        type: "array",
        items: { type: "string" },
        description: "Up to 4 limits of this scan (whole-body bone is not diagnostic, strength is separate, etc.).",
      },
    },
    required: ["headline", "sections", "raise", "limitations"],
  },
};

export const DEXA_INTERPRET_SYSTEM = `You are George, writing a short member-facing reading of one DEXA body-composition scan for Sanative.

Hard rules:
- Use only FACTS. Never invent a result, grade, percentile, blood test, VALD test or VO2 test.
- Statuses (Optimal, Suboptimal, Out of range, Tracked) and NHANES percentiles are already computed in FACTS. Copy them; never change them. Never re-grade DEXA from blood, VALD or VO2.
- Direction of grades (already applied in FACTS — do not reverse them):
  - Body fat, FMI, trunk fat ratios, VAT, android/gynoid: higher is worse. If status is Optimal and the percentile is low, that is favourable — never call low fat a problem, deficiency, or something to raise.
  - Lean mass and bone density: lower is worse. If status is Optimal and the percentile is high, that is favourable — do not treat high lean or bone as a concern.
  - BMI and body weight: two-sided (both low and high weight-for-height can be Suboptimal). Do not apply the fat rule to BMI.
- Never diagnose osteoporosis, osteopenia, sarcopenia or obesity. Never say "you have" a disease. Whole-body bone is not a diagnostic hip/spine scan.
- Every number you write must appear in FACTS (you may round). Cite metricIds copied exactly from FACTS for each section.
- If blood, VALD or VO2 are absent, do not invent them. If present, you may relate them in plain language to VAT/FMI, ALMI or fitness — without changing DEXA grades.
- Write for the member: clear, calm, no device brand names, no doses, no promises.
- Include a bone section when bone measures are in FACTS, and always note it is not a diagnosis.
- Call ${TOOL_NAME} only.`;

export interface ModelCall {
  system: string;
  user: string;
}

export type ModelCaller = (call: ModelCall) => Promise<unknown>;

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("George took too long to write this reading. Please try again.")), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const callDexaClaude: ModelCaller = async ({ system, user }) => {
  const anthropic = new Anthropic();
  const message = await withTimeout(
    anthropic.messages.create({
      model: DEXA_INTERPRET_MODEL,
      max_tokens: MAX_TOKENS,
      temperature: 0.2,
      system,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tools: [DEXA_INTERPRET_TOOL as any],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tool_choice: { type: "tool", name: TOOL_NAME } as any,
      messages: [{ role: "user", content: user }],
    }),
    TIMEOUT_MS
  );
  if (message.stop_reason === "max_tokens") {
    throw new Error("The reading was cut short before it was finished. Please try again.");
  }
  const toolUse = message.content.find((block) => block.type === "tool_use" && block.name === TOOL_NAME);
  if (!toolUse || toolUse.type !== "tool_use") {
    throw new Error("George did not return a reading. Please try again.");
  }
  return toolUse.input;
};

function repairRequest(facts: string, draft: DexaNarrative, flags: readonly DexaReviewFlag[]): string {
  const problems = flags.map((flag, index) => `${index + 1}. ${flag.where}: ${flag.detail}`).join("\n");
  return `FACTS\n${facts}\n\nYOUR DRAFT\n${JSON.stringify(draft)}\n\nAn automatic check found these problems:\n${problems}\n\nSubmit the full reading again with each problem fixed. Keep what was right. Do not invent anything not in FACTS.`;
}

export interface DexaInterpretResult {
  narrative: DexaNarrative;
  flags: DexaReviewFlag[];
  repaired: boolean;
}

export async function generateDexaReading(
  facts: DexaFacts,
  caller: ModelCaller = callDexaClaude
): Promise<DexaInterpretResult> {
  const prompt = factsForPrompt(facts);
  const first = sanitizeDexaNarrative(
    await caller({ system: DEXA_INTERPRET_SYSTEM, user: `FACTS\n${prompt}\n\nWrite the reading. Call ${TOOL_NAME} only.` }),
    facts
  );
  if (!narrativeIsUsable(first.narrative)) {
    throw new Error("George's reading came back incomplete. Please try again.");
  }
  const firstFlags = [...first.flags, ...verifyDexaNarrative(first.narrative, facts)];
  const toFix = fixableDexaFlags(firstFlags);
  if (toFix.length === 0) return { narrative: first.narrative, flags: firstFlags, repaired: false };

  try {
    const second = sanitizeDexaNarrative(
      await caller({ system: DEXA_INTERPRET_SYSTEM, user: repairRequest(prompt, first.narrative, toFix) }),
      facts
    );
    if (narrativeIsUsable(second.narrative)) {
      const secondFlags = [...second.flags, ...verifyDexaNarrative(second.narrative, facts)];
      if (fixableDexaFlags(secondFlags).length < toFix.length) {
        return { narrative: second.narrative, flags: secondFlags, repaired: true };
      }
    }
  } catch (error) {
    console.warn("[dexa-interpret] correction pass failed", error instanceof Error ? error.message : error);
  }
  return { narrative: first.narrative, flags: firstFlags, repaired: false };
}

/** Member-visible when verify has no hard diagnosis/number failures. */
export function readingIsMemberSafe(flags: readonly DexaReviewFlag[]): boolean {
  return !flags.some((flag) => flag.kind === "diagnosis" || flag.kind === "number" || flag.kind === "missing_source");
}
