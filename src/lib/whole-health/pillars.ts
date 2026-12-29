/**
 * The health areas of the Whole health report and what sits in each.
 *
 * A measure can sit in more than one area: CRP matters to the heart and to cancer screening.
 * Any panel biomarker that does not slot into the named areas goes in Sanative.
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

const KIDNEY_MINERALS = ["calcium", "corrected_calcium", "phosphorus"] as const;

const NAMED_PILLARS: readonly PillarDef[] = [
  {
    id: "cardiovascular",
    label: "Cardiovascular",
    about: "Your heart, your blood vessels and the fats and inflammation markers that travel with them.",
    headline: ["blood:ldl_cholesterol", "blood:hdl_cholesterol", "blood:triglycerides", "blood:crp"],
    caution: null,
    groups: [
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
    id: "strength",
    label: "Physical Strength + Fitness",
    about: "How strong you are, how well you use oxygen, and the muscle that supports both.",
    headline: ["vo2:max", "dexa:appendicularLeanIndex", "dexa:leanMassIndex"],
    caution: null,
    groups: [
      {
        id: "strength.fitness",
        label: "Cardio fitness",
        about: "Measured on your VO2 max test: the most oxygen your body used during hard exercise, and the heart rates that went with each level of effort.",
        source: "vo2",
        ids: FITNESS,
      },
      {
        id: "strength.muscle",
        label: "Muscle mass",
        about: "Measured on your DEXA scan: your lean tissue, relative to your height, and side by side for your arms and legs.",
        source: "dexa",
        ids: MUSCLE,
      },
      {
        id: "strength.power",
        label: "Strength and power",
        about: "Measured on force plates and dynamometers: how much force you can produce, and how even it is between sides.",
        source: "vald",
        ids: [],
        vald: "strength",
      },
    ],
  },
  {
    id: "frailty",
    label: "Frailty Score",
    about: "Steadiness, bone density, muscle reserve and the blood markers that sit with physical resilience.",
    headline: ["dexa:appendicularLeanIndex", "dexa:tScore", "blood:albumin"],
    caution: null,
    groups: [
      {
        id: "frailty.balance",
        label: "Balance",
        about: "Measured on force plates: how steady you are when standing still.",
        source: "vald",
        ids: [],
        vald: "balance",
      },
      {
        id: "frailty.bone",
        label: "Bone density",
        about: "Measured on your DEXA scan: the amount of mineral in your bones, in total and by region.",
        source: "dexa",
        ids: BONE,
      },
      {
        id: "frailty.reserve",
        label: "Muscle reserve",
        about: "Lean tissue relative to height, used here as a reserve rather than a strength test.",
        source: "dexa",
        ids: ["dexa:appendicularLeanIndex", "dexa:leanMassIndex"],
      },
      {
        id: "frailty.blood",
        label: "Resilience blood markers",
        about: "Blood markers that sit with physical resilience, including albumin and the minerals used to maintain bone.",
        source: "blood",
        ids: ["albumin", "vitamin_d", "calcium", "corrected_calcium", "phosphorus"],
      },
    ],
  },
  {
    id: "liver",
    label: "Liver & digestive",
    about: "Enzymes and proteins your liver makes or releases, and scores worked out from them.",
    headline: ["blood:alt", "blood:ggt", "blood:albumin"],
    caution: null,
    groups: [
      {
        id: "liver.blood",
        label: "Liver",
        about: "Enzymes and proteins your liver makes or releases, and scores worked out from them.",
        source: "blood",
        ids: panel("liver"),
      },
    ],
  },
  {
    id: "kidneys",
    label: "Kidneys & urinary",
    about: "How well your kidneys filter your blood, and the salts they keep in balance.",
    headline: ["blood:egfr", "blood:creatinine", "blood:uacr"],
    caution: null,
    groups: [
      {
        id: "kidneys.blood",
        label: "Kidney",
        about: "How well your kidneys filter your blood, and the salts they keep in balance.",
        source: "blood",
        ids: panel("kidney", KIDNEY_MINERALS),
      },
    ],
  },
  {
    id: "metabolic",
    label: "Metabolic Health",
    about: "How your body handles sugar and stores fat.",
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
        ids: panel("metabolism"),
      },
      {
        id: "metabolic.fat",
        label: "Fat distribution",
        about: "Measured on your DEXA scan: how much fat you carry and where it sits, including the fat held around your organs.",
        source: "dexa",
        ids: BODY_FAT,
      },
    ],
  },
  {
    id: "vitamins",
    label: "Vitamins & minerals",
    about: "Vitamins, iron and minerals measured in your blood.",
    headline: ["blood:vitamin_d", "blood:ferritin", "blood:vitamin_b12", "blood:magnesium"],
    caution: null,
    groups: [
      {
        id: "vitamins.vitamins",
        label: "Vitamins",
        about: "Vitamin levels measured in your blood.",
        source: "blood",
        ids: ["vitamin_d", "vitamin_b12", "active_b12", "folate"],
      },
      {
        id: "vitamins.iron",
        label: "Iron studies",
        about: "The iron in your blood, the iron you have stored, and how much of your carrying capacity is in use.",
        source: "blood",
        ids: ["ferritin", "iron", "transferrin_saturation", "tibc"],
      },
      {
        id: "vitamins.minerals",
        label: "Minerals",
        about: "Mineral levels measured in your blood.",
        source: "blood",
        ids: ["magnesium", "zinc", "selenium", "copper", "calcium", "corrected_calcium", "phosphorus"],
      },
    ],
  },
  {
    id: "cancer",
    label: "Cancer Screening",
    about: "Your family history and the general blood markers on file. Screening itself is done with dedicated tests.",
    headline: [],
    caution:
      "The blood markers here are general health markers. They are not cancer tests, and a result in range does not rule cancer in or out. Which screening tests suit you depends on your age, sex and family history.",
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
];

function namedBloodMarkerIds(): Set<string> {
  const ids = new Set<string>();
  for (const pillar of NAMED_PILLARS) {
    for (const group of pillar.groups) {
      if (group.source === "blood") for (const id of group.ids) ids.add(id);
    }
  }
  return ids;
}

/** Panel biomarkers that did not slot into the named areas. */
export function sanativeBloodMarkerIds(): string[] {
  const placed = namedBloodMarkerIds();
  const leftover: string[] = [];
  for (const category of Object.values(bloodPanelConfig)) {
    for (const marker of category.biomarkers) {
      if (!placed.has(marker.id) && !leftover.includes(marker.id)) leftover.push(marker.id);
    }
  }
  return leftover;
}

const SANATIVE_PILLAR: PillarDef = {
  id: "sanative",
  label: "Sanative",
  about: "Panel results that sit outside the named health areas, kept together so every marker on file is still in the report.",
  headline: [],
  caution: null,
  groups: [
    {
      id: "sanative.blood",
      label: "Other panel markers",
      about: "Thyroid, hormones, blood count, inflammation scores and any other panel marker that does not sit in the named areas.",
      source: "blood",
      ids: sanativeBloodMarkerIds(),
    },
  ],
};

export const PILLARS: readonly PillarDef[] = [...NAMED_PILLARS, SANATIVE_PILLAR];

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

/** The report areas a blood marker belongs to, in sidebar order. */
export function pillarsForBloodMarker(markerId: string): PillarId[] {
  return PILLARS.filter((pillar) =>
    pillar.groups.some((group) => group.source === "blood" && group.ids.includes(markerId))
  ).map((pillar) => pillar.id);
}
