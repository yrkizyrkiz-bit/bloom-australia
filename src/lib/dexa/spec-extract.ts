import { readFileSync } from "fs";
import { join } from "path";
import Anthropic from "@anthropic-ai/sdk";
import { DEXA_INTERPRET_MODEL } from "./interpret";
import { emptyCompositionRow, emptyDexaReport, type DexaReportData } from "./report";

export const DEXA_EXTRACT_PROMPT_VERSION = "extract-v1";

function promptText(): string {
  return readFileSync(join(process.cwd(), "src/lib/dexa/prompts/extract-v1.md"), "utf8");
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function field(source: Record<string, unknown>, key: string): unknown {
  const entry = source[key];
  if (entry && typeof entry === "object" && "value" in (entry as object)) {
    return (entry as { value: unknown }).value;
  }
  return entry;
}

/** Map Claude extraction JSON onto the stored DEXA report shape. */
export function reportFromExtraction(input: unknown): DexaReportData | null {
  if (!input || typeof input !== "object") return null;
  const source = input as Record<string, unknown>;
  const report = emptyDexaReport("hologic");
  const scanDate = str(field(source, "scanDate")) ?? str(field(source, "scan_date"));
  if (!scanDate || !/^\d{4}-\d{2}-\d{2}$/.test(scanDate)) return null;
  report.scanDate = scanDate;
  report.provider = str(field(source, "provider"));
  const sex = str(field(source, "sex"))?.toLowerCase();
  report.sex = sex === "female" || sex === "male" ? sex : null;
  report.heightCm = num(field(source, "heightCm")) ?? num(field(source, "height_cm"));
  report.weightKg = num(field(source, "weightKg")) ?? num(field(source, "weight_kg"));
  report.indices.percentFat = num(field(source, "bodyFatPct")) ?? num(field(source, "body_fat_pct"));
  report.indices.vatMassG = num(field(source, "vatMassG")) ?? num(field(source, "vat_mass_g"));
  report.indices.vatVolumeCm3 = num(field(source, "vatVolumeCm3")) ?? num(field(source, "vat_volume_cm3"));
  report.indices.androidGynoidRatio = num(field(source, "androidGynoidRatio")) ?? num(field(source, "android_gynoid_ratio"));
  report.indices.fatMassIndex = num(field(source, "printedFmi")) ?? num(field(source, "fmi"));
  report.indices.appendicularLeanIndex = num(field(source, "printedRsmi")) ?? num(field(source, "rsmi"));
  report.indices.bmi = num(field(source, "printedBmi")) ?? num(field(source, "bmi"));
  report.indices.totalMassKg = report.weightKg;

  const total = emptyCompositionRow("total");
  total.fatG = num(field(source, "totalFatMassG")) ?? num(field(source, "total_fat_mass_g"));
  total.leanG = num(field(source, "totalLeanMassG")) ?? num(field(source, "total_lean_mass_g"));
  total.bmcG = num(field(source, "bmcG")) ?? num(field(source, "bmc_g"));
  total.leanPlusBmcG =
    total.leanG !== null && total.bmcG !== null ? total.leanG + total.bmcG : num(field(source, "fatFreeMassG"));
  total.percentFat = report.indices.percentFat;
  total.totalMassG = num(field(source, "totalMassG")) ?? num(field(source, "total_mass_g"));
  report.composition.push(total);

  for (const [region, key] of [
    ["left_arm", "leftArmLeanG"],
    ["right_arm", "rightArmLeanG"],
    ["left_leg", "leftLegLeanG"],
    ["right_leg", "rightLegLeanG"],
  ] as const) {
    const lean = num(field(source, key)) ?? num(field(source, key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)));
    if (lean === null) continue;
    const row = emptyCompositionRow(region);
    row.leanG = lean;
    report.composition.push(row);
  }

  const android = emptyCompositionRow("android");
  android.percentFat = num(field(source, "androidFatPct")) ?? num(field(source, "android_fat_pct"));
  if (android.percentFat !== null) report.composition.push(android);
  const gynoid = emptyCompositionRow("gynoid");
  gynoid.percentFat = num(field(source, "gynoidFatPct")) ?? num(field(source, "gynoid_fat_pct"));
  if (gynoid.percentFat !== null) report.composition.push(gynoid);

  const hipSide = (str(field(source, "hipSide")) ?? str(field(source, "hip_side")) ?? "left").toLowerCase();
  report.diagnosticBone = {
    spineTScore: num(field(source, "spineT")) ?? num(field(source, "spine_t")),
    spineZScore: num(field(source, "spineZ")) ?? num(field(source, "spine_z")),
    hipLeftTScore: hipSide.startsWith("r") ? null : num(field(source, "hipT")) ?? num(field(source, "hip_t")),
    hipLeftZScore: hipSide.startsWith("r") ? null : num(field(source, "hipZ")) ?? num(field(source, "hip_z")),
    hipRightTScore: hipSide.startsWith("r") ? num(field(source, "hipT")) ?? num(field(source, "hip_t")) : null,
    hipRightZScore: hipSide.startsWith("r") ? num(field(source, "hipZ")) ?? num(field(source, "hip_z")) : null,
  };

  const hasNumbers =
    report.composition.some((row) => row.leanG !== null || row.fatG !== null) ||
    Object.values(report.indices).some((value) => value !== null);
  return hasNumbers ? report : null;
}

export async function extractDexaWithClaude(pdf: Uint8Array): Promise<DexaReportData | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const anthropic = new Anthropic();
  const message = await anthropic.messages.create({
    model: DEXA_INTERPRET_MODEL,
    max_tokens: 2500,
    temperature: 0,
    system: promptText(),
    tools: [
      {
        name: "submit_dexa_extraction",
        description: "Submit the raw DEXA measurements.",
        input_schema: { type: "object", additionalProperties: true },
      },
    ],
    tool_choice: { type: "tool", name: "submit_dexa_extraction" },
    messages: [
      {
        role: "user",
        content: [
          {
            type: "document",
            source: { type: "base64", media_type: "application/pdf", data: Buffer.from(pdf).toString("base64") },
          },
          { type: "text", text: "Extract the printed measurements from this DEXA report." },
        ],
      },
    ],
  });
  const tool = message.content.find((block) => block.type === "tool_use" && block.name === "submit_dexa_extraction");
  if (!tool || tool.type !== "tool_use") return null;
  return reportFromExtraction(tool.input);
}
