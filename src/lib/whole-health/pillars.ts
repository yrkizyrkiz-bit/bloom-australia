/**
 * The six health areas of the Whole health report and what sits in each.
 *
 * A measure can sit in more than one area: vitamin D matters to bones and to nutrition.
 * The wording here is Sanative's own and is definition only. It says what a group measures,
 * never what a good number is.
 */
import { bloodPanelConfig, type BloodPanelCategoryKey } from "@/data/bloodPanelConfig";
import type { PillarId, SourceKind } from "./types";

export type ValdGroupKind = "strength" | "balance";

export interface PillarGroupDef {
  id: string;
  label: string;
  about: string;
  source: SourceKind;
  /** Blood: biomarker ids. DEXA and VO2: metric ids, in display order. */
  ids: readonly string[];
  /** Strength and balance testing: which kind of test belongs here. */
  vald?: ValdGroupKind;
}

export interface PillarDef {
  id: PillarId;
  label: string;
  about: string;
  groups: readonly PillarGroupDef[];
  /** Measures to lead with when they are on file, after any flagged blood markers. */
  headline: readonly string[];
  caution: string | null;
}

const panel = (key: BloodPanelCategoryKey, skip: readonly string[] = []): string[] =>
  bloodPanelConfig[key].biomarkers.map((marker) => marker.id).filter((id) => !skip.includes(id));

/** Balance tests, by the words providers use for them. Everything else is strength or power. */
const BALANCE_TEST = /balance|stance|sway|stability|postur/i;

export function valdGroupKind(testName: string): ValdGroupKind {
  return BALANCE_TEST.test(testName) ? "balance" : "strength";
}

export const SOURCE_LABEL: Record<SourceKind, string> = {
  blood: "Blood tests",
  dexa: "DEXA scan",
  vo2: "VO2 max test",
  vald: "Strength and balance testing",
};

/** How each source is named when a single number is credited to it. */
export const SOURCE_CREDIT: Record<SourceKind, string> = {
  blood: "Blood test",
  dexa: "DEXA scan",
  vo2: "VO2 max test",
  vald: "Strength and balance testing",
};

const BODY_FAT: readonly string[] = [
  "dexa:vatMassG",
  "dexa:vatAreaCm2",
  "dexa:vatVolumeCm3",
  "dexa:satAreaCm2",
  "dexa:percentFat",
  "dexa:fatMassIndex",
  "dexa:androidGynoidRatio",
  "dexa:trunkLegsFatRatio",
  "dexa:trunkLimbFatMassRatio",
  "dexa:bmi",
  "dexa:totalMassKg",
  "dexa:metabolicRateKcal",
];

const BONE: readonly string[] = [
  "dexa:totalBmd",
  "dexa:tScore",
  "dexa:zScore",
  "dexa:bmd.l_spine",
  "dexa:bmd.t_spine",
  "dexa:bmd.pelvis",
  "dexa:bmd.left_leg",
  "dexa:bmd.right_leg",
  "dexa:bmd.left_arm",
  "dexa:bmd.right_arm",
  "dexa:percentBone",
  "dexa:bmcHeightIndex",
];

const MUSCLE: readonly string[] = [
  "dexa:leanMassIndex",
  "dexa:appendicularLeanIndex",
  "dexa:percentLean",
  "dexa:lean.left_arm",
  "dexa:lean.right_arm",
  "dexa:lean.left_leg",
  "dexa:lean.right_leg",
];

const FITNESS: readonly string[] = [
  "vo2:max",
  "vo2:maxHeartRate",
  "vo2:maxPower",
  "vo2:vt1HeartRate",
  "vo2:vt2HeartRate",
  "vo2:zone2HeartRate",
  "vo2:zone3HeartRate",
  "vo2:zone4HeartRate",
  "vo2:zone5HeartRate",
];

export const PILLARS: readonly PillarDef[] = [
  {
    id: "cardiovascular",
    label: "Cardiovascular",
    about: "Your heart, your blood vessels and how well your body takes in and uses oxygen.",
    headline: ["vo2:max", "blood:ldl_cholesterol", "blood:hdl_cholesterol", "blood:triglycerides", "blood:crp"],
    caution: null,
    groups: [
      {
        id: "cardiovascular.fitness",
        label: "Cardio fitness",
        about: "Measured on your VO2 max test: the most oxygen your body used during hard exercise, and the heart rates that went with each level of effort.",
        source: "vo2",
        ids: FITNESS,
      },
      {
        id: "cardiovascular.lipids",
        label: "Cholesterol and blood fats",
        about: "The fats carried in your blood, and the particles that carry them.",
        source: "blood",
        ids: [
          "ldl_cholesterol",
          "hdl_cholesterol",
          "total_cholesterol",
          "triglycerides",
          "non_hdl_cholesterol",
          "vldl_cholesterol",
          "remnant_cholesterol",
        ],
      },
      {
        id: "cardiovascular.ratios",
        label: "Heart risk ratios",
        about: "Ratios worked out from your cholesterol and blood fat results. They compare one kind of blood fat with another.",
        source: "blood",
        ids: [
          "tc_hdl_ratio",
          "ldl_hdl_ratio",
          "tg_hdl_ratio",
          "atherogenic_index_plasma",
          "atherogenic_coefficient",
        ],
      },
      {
        id: "cardiovascular.inflammation",
        label: "Inflammation and vessel markers",
        about: "Blood markers that rise with inflammation or relate to the lining of blood vessels and clotting.",
        source: "blood",
        ids: ["crp", "homocysteine", "fibrinogen"],
      },
    ],
  },
  {
    id: "metabolic",
    label: "Metabolic",
    about: "How your body handles sugar and stores fat, and the hormones that steer both.",
    headline: [
      "blood:insulin",
      "blood:glucose",
      "blood:homa_ir",
      "blood:hba1c",
      "dexa:vatMassG",
      "dexa:percentFat",
    ],
    caution: null,
    groups: [
      {
        id: "metabolic.sugar",
        label: "Sugar processing",
        about: "Your blood sugar, the insulin that manages it, and scores worked out from the two.",
        source: "blood",
        ids: [
          "glucose",
          "hba1c",
          "estimated_average_glucose",
          "insulin",
          "homa_ir",
          "homa_b",
          "quicki",
          "mcauley_index",
          "tyg_index",
          "uric_acid",
          "uric_acid_hdl_ratio",
        ],
      },
      {
        id: "metabolic.fat",
        label: "Fat distribution",
        about: "Measured on your DEXA scan: how much fat you carry and where it sits, including the fat held around your organs.",
        source: "dexa",
        ids: BODY_FAT,
      },
      {
        id: "metabolic.hormones",
        label: "Hormones",
        about: "Hormones that affect energy, body composition, stress and reproductive health.",
        source: "blood",
        ids: panel("hormones"),
      },
    ],
  },
  {
    id: "musculoskeletal",
    label: "Musculoskeletal",
    about: "Your bones, your muscle, and how strong and steady you are.",
    headline: [
      "dexa:appendicularLeanIndex",
      "dexa:leanMassIndex",
      "dexa:tScore",
      "dexa:zScore",
      "dexa:totalBmd",
      "blood:vitamin_d",
    ],
    caution: null,
    groups: [
      {
        id: "musculoskeletal.bone",
        label: "Bone density",
        about: "Measured on your DEXA scan: the amount of mineral in your bones, in total and by region.",
        source: "dexa",
        ids: BONE,
      },
      {
        id: "musculoskeletal.muscle",
        label: "Muscle mass",
        about: "Measured on your DEXA scan: your lean tissue, relative to your height, and side by side for your arms and legs.",
        source: "dexa",
        ids: MUSCLE,
      },
      {
        id: "musculoskeletal.strength",
        label: "Strength and power",
        about: "Measured on force plates and dynamometers: how much force you can produce, and how even it is between sides.",
        source: "vald",
        ids: [],
        vald: "strength",
      },
      {
        id: "musculoskeletal.balance",
        label: "Balance",
        about: "Measured on force plates: how steady you are when standing still.",
        source: "vald",
        ids: [],
        vald: "balance",
      },
      {
        id: "musculoskeletal.blood",
        label: "Bone-related blood markers",
        about: "Blood markers the body uses to build and maintain bone.",
        source: "blood",
        ids: ["vitamin_d", "calcium", "corrected_calcium", "phosphorus"],
      },
    ],
  },
  {
    id: "cancer",
    label: "Cancer screening",
    about: "Your family history and the general blood markers on file. Screening itself is done with dedicated tests.",
    headline: [],
    caution:
      "The blood markers here are general health markers. They are not cancer tests, and a result in range does not rule cancer in or out. Which screening tests suit you depends on your age, sex and family history, and is a decision to make with your health practitioner.",
    groups: [
      {
        id: "cancer.blood",
        label: "General blood markers",
        about: "A white cell count and markers of inflammation. They change for many everyday reasons.",
        source: "blood",
        ids: ["wbc", "crp", "esr"],
      },
    ],
  },
  {
    id: "organ",
    label: "Organ function",
    about: "How your blood, liver, kidneys and thyroid are working.",
    headline: ["blood:hemoglobin", "blood:alt", "blood:egfr", "blood:tsh"],
    caution: null,
    groups: [
      {
        id: "organ.blood",
        label: "Blood",
        about: "Your red cells, white cells and platelets: the full blood count.",
        source: "blood",
        ids: panel("blood"),
      },
      {
        id: "organ.liver",
        label: "Liver",
        about: "Enzymes and proteins your liver makes or releases, and scores worked out from them.",
        source: "blood",
        ids: panel("liver"),
      },
      {
        id: "organ.kidney",
        label: "Kidney",
        about: "How well your kidneys filter your blood, and the salts they keep in balance.",
        source: "blood",
        ids: panel("kidney"),
      },
      {
        id: "organ.thyroid",
        label: "Thyroid",
        about: "The hormones that set the pace of your metabolism, and the signal that controls them.",
        source: "blood",
        ids: panel("thyroid"),
      },
      {
        id: "organ.inflammation",
        label: "Inflammation",
        about: "Markers of inflammation across the body, and ratios worked out from your blood count.",
        source: "blood",
        ids: panel("inflammation", ["phenotypic_age", "age_acceleration"]),
      },
    ],
  },
  {
    id: "other",
    label: "Nutrients and other",
    about: "Vitamins, iron and minerals, and age estimates worked out from your blood results.",
    headline: ["blood:vitamin_d", "blood:ferritin", "blood:vitamin_b12", "blood:magnesium"],
    caution: null,
    groups: [
      {
        id: "other.vitamins",
        label: "Vitamins",
        about: "Vitamin levels measured in your blood.",
        source: "blood",
        ids: ["vitamin_d", "vitamin_b12", "active_b12", "folate"],
      },
      {
        id: "other.iron",
        label: "Iron studies",
        about: "The iron in your blood, the iron you have stored, and how much of your carrying capacity is in use.",
        source: "blood",
        ids: ["ferritin", "iron", "transferrin_saturation", "tibc"],
      },
      {
        id: "other.minerals",
        label: "Minerals",
        about: "Mineral levels measured in your blood.",
        source: "blood",
        ids: ["magnesium", "zinc", "selenium", "copper"],
      },
      {
        id: "other.age",
        label: "Calculated age markers",
        about: "An estimate worked out from several of your blood results. It is a calculation, not a measurement.",
        source: "blood",
        ids: ["phenotypic_age", "age_acceleration"],
      },
    ],
  },
];

export function pillarLabel(id: PillarId): string {
  return PILLARS.find((pillar) => pillar.id === id)?.label ?? id;
}

/** Every blood marker id that appears in any pillar. */
export function pillarBloodMarkerIds(): Set<string> {
  const ids = new Set<string>();
  for (const pillar of PILLARS) {
    for (const group of pillar.groups) {
      if (group.source === "blood") for (const id of group.ids) ids.add(id);
    }
  }
  return ids;
}
