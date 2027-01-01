import { MEMBER_ROUTES } from "@/lib/portal/navigation";

/**
 * One-off services shown from the Services navigation.
 * Copy follows the Sanative services spec. Square brackets in that spec are
 * omitted here, as are the reference prices and any figure still waiting on clinical
 * sign-off (scan frequency, results turnaround, lead time, practitioner
 * credentials). Photographs must already belong to Sanative. Resource diagrams
 * stay empty until they are redrawn or licensed and clinically checked.
 */

export const PRICE_TO_BE_CONFIRMED = "Price to be confirmed";

export const SERVICE_FILTERS = [
  { id: "all", label: "All" },
  { id: "packages", label: "Packages" },
  { id: "scans", label: "Scans" },
  { id: "blood", label: "Blood Tests" },
  { id: "consults", label: "Consults & Treatments" },
  { id: "other", label: "Other" },
  { id: "genetics", label: "Genetics" },
] as const;

export type ServiceFilter = (typeof SERVICE_FILTERS)[number]["id"];
export type ServiceCategory = Exclude<ServiceFilter, "all">;

export type ServiceBullet = {
  lead?: string;
  text: string;
  href?: string;
  hrefLabel?: string;
};

export type ServiceSection = {
  label: string;
  bullets: ServiceBullet[];
};

export type ServiceImage = {
  src: string;
  alt: string;
};

/** Still images only. Video is a later recommendation and is not used in the hero. */
export type ServiceResource = {
  title: string;
  src: string;
  alt: string;
  /** Scan examples and charts need this line in the viewer. */
  notForDiagnosticUse?: boolean;
};

export type ServiceOffering = {
  id: string;
  name: string;
  /** Standard whole Australian dollars, set by Sanative. */
  priceAud: number;
  /** Virgin Active member price, when this offering has one. */
  virginActivePriceAud?: number;
  /** Catalogue ids fulfilled when this package is purchased. */
  includesServiceIds?: readonly string[];
  category: ServiceCategory;
  categoryLabel: string;
  cardDescription: string;
  image: ServiceImage | null;
  headline: string;
  intro: string;
  sections: ServiceSection[];
  note: string | null;
  resources: ServiceResource[];
  showAssistantRow: boolean;
};

const CATEGORY_LABEL: Record<ServiceCategory, string> = {
  packages: "Packages",
  scans: "Scans",
  blood: "Blood Tests",
  consults: "Consults & Treatments",
  other: "Other",
  genetics: "Genetics",
};

export const HEALTH_CHECK_SERVICE_ID = "health-check";
export const SANATIVE_360_SERVICE_ID = "sanative-360";
export const SANATIVE_360_PLUS_SERVICE_ID = "sanative-360-plus";

export function isSanative360PackageId(id: string | null | undefined): boolean {
  return id === SANATIVE_360_SERVICE_ID || id === SANATIVE_360_PLUS_SERVICE_ID;
}

export function servicePath(id: string): string {
  return `${MEMBER_ROUTES.services}/${id}`;
}

/**
 * Photographs already cleared for the catalogue. Services without a matching
 * picture still render a plain field rather than a borrowed image.
 */
const NUTRITION_IMAGE: ServiceImage = {
  src: "/images/remote/unsplash/photo-1511690656952-34342bb7c2f2.webp",
  alt: "Nutrition Consult",
};

const DEXA_IMAGE: ServiceImage = {
  src: "/images/portal/services/dexa-scan.webp",
  alt: "DEXA scan",
};

const BIOMARKERS_IMAGE: ServiceImage = {
  src: "/images/portal/services/biomarkers.webp",
  alt: "Sanative biomarker blood test",
};

const VO2_IMAGE: ServiceImage = {
  src: "/images/portal/services/vo2-max.webp",
  alt: "VO2 max test",
};

export const SERVICE_CATALOGUE: readonly ServiceOffering[] = [
  {
    id: HEALTH_CHECK_SERVICE_ID,
    name: "Sanative Health Check",
    priceAud: 299,
    virginActivePriceAud: 199,
    category: "packages",
    categoryLabel: "Medical health",
    cardDescription:
      "Up to 85 biomarkers, a 15-minute doctor referral, blood collection, a 30-minute doctor consultation, and 12-month app access.",
    image: BIOMARKERS_IMAGE,
    headline: "A medical check-up with biomarkers, a doctor referral, and a results consultation.",
    intro:
      "Sanative Health Check covers up to 85 biomarkers, one blood collection, a 15-minute initial doctor referral, and a 30-minute doctor consultation, with 12 months of app access.",
    showAssistantRow: true,
    note: null,
    resources: [],
    sections: [
      {
        label: "What's included",
        bullets: [
          { text: "Up to 85 biomarkers" },
          { text: "Initial doctor referral, 15 minutes" },
          { text: "Blood collection" },
          { text: "Doctor consultation, 30 minutes" },
          { text: "12-month app access" },
        ],
      },
      {
        label: "Pricing",
        bullets: [
          { text: "Public price $299" },
          { text: "Virgin Active upfront price $199" },
          { text: "Virgin Active discount 33%" },
          { text: "Member saving $100" },
        ],
      },
    ],
  },
  {
    id: SANATIVE_360_SERVICE_ID,
    name: "Sanative 360",
    priceAud: 1199,
    virginActivePriceAud: 959,
    includesServiceIds: ["dexa-scan", "vo2-max"],
    category: "packages",
    categoryLabel: "Complete health & performance",
    cardDescription:
      "Up to 85 biomarkers, two blood collections, two doctor consultations, DEXA, VO2 max, VALD, a personalised action plan, and 12-month app access.",
    image: null,
    headline: "Medical health and physical performance across a full year of testing.",
    intro:
      "Sanative 360 includes up to 85 biomarkers, two blood collections, a 15-minute initial doctor referral, two 30-minute doctor consultations, one DEXA scan, one VO2 max test, one VALD assessment, and a personalised action plan, with 12 months of app access.",
    showAssistantRow: true,
    note: null,
    resources: [],
    sections: [
      {
        label: "What's included",
        bullets: [
          { text: "Up to 85 biomarkers" },
          { text: "Initial doctor referral, 15 minutes" },
          { text: "Two blood collections" },
          { text: "Two doctor consultations, 30 minutes each" },
          { text: "One DEXA scan" },
          { text: "One VO2 max test" },
          { text: "One VALD assessment" },
          { text: "Personalised action plan" },
          { text: "12-month app access" },
        ],
      },
      {
        label: "Pricing",
        bullets: [
          { text: "Public price $1,199" },
          { text: "Virgin Active upfront price $959" },
          { text: "Virgin Active discount 20%" },
          { text: "Member saving $240" },
          { text: "Weekly equivalent direct debit $20" },
          { text: "Fortnightly direct debit $40" },
          { text: "Annual direct debit total $1,040" },
          { text: "Upfront upgrade after Check Up $760" },
        ],
      },
    ],
  },
  {
    id: SANATIVE_360_PLUS_SERVICE_ID,
    name: "Sanative 360 plus",
    priceAud: 2399,
    virginActivePriceAud: 1799,
    includesServiceIds: ["dexa-scan", "vo2-max"],
    category: "packages",
    categoryLabel: "Complete health & performance",
    cardDescription:
      "Up to 100 biomarkers, three blood collections, three doctor consultations, three DEXA scans, two VO2 max tests, two VALD assessments, quarterly progress tracking, and 12-month app access.",
    image: null,
    headline: "A full year of medical and physical testing, with quarterly progress tracking.",
    intro:
      "Sanative 360 plus includes up to 100 biomarkers, three blood collections, a 15-minute initial doctor referral, three 30-minute doctor consultations, three DEXA scans, two VO2 max tests, two VALD assessments, a personalised action plan, and quarterly progress tracking, with 12 months of app access.",
    showAssistantRow: true,
    note: null,
    resources: [],
    sections: [
      {
        label: "What's included",
        bullets: [
          { text: "Up to 100 biomarkers" },
          { text: "Initial doctor referral, 15 minutes" },
          { text: "Three blood collections" },
          { text: "Three doctor consultations, 30 minutes each" },
          { text: "Three DEXA scans" },
          { text: "Two VO2 max tests" },
          { text: "Two VALD assessments" },
          { text: "Personalised action plan" },
          { text: "Quarterly progress tracking" },
          { text: "12-month app access" },
        ],
      },
      {
        label: "Pricing",
        bullets: [
          { text: "Public price $2,399" },
          { text: "Virgin Active upfront price $1,799" },
          { text: "Virgin Active discount 25%" },
          { text: "Member saving $600" },
          { text: "Weekly equivalent direct debit $40" },
          { text: "Fortnightly direct debit $80" },
          { text: "Annual direct debit total $2,080" },
          { text: "Upfront upgrade after Check Up $1,600" },
        ],
      },
    ],
  },
  {
    id: "doctor-consult",
    name: "Doctor Consult",
    priceAud: 199,
    category: "consults",
    categoryLabel: CATEGORY_LABEL.consults,
    cardDescription:
      "A private session with a Sanative doctor to go through your goals, concerns and plan.",
    image: null,
    headline: "One-on-one medical guidance from a Sanative doctor, built around your own data.",
    intro:
      "Talk through what is on your mind with a doctor who has your history and results in front of them, and leave knowing what to do next.",
    showAssistantRow: true,
    note: null,
    resources: [],
    sections: [
      {
        label: "What it is",
        bullets: [
          { text: "A 30-minute appointment with a Sanative doctor" },
          { text: "A review of your history, goals, symptoms and concerns" },
          {
            text: "A conversation about which tests or next steps suit your situation and recent results",
          },
          { text: "Advice specific to your priorities" },
        ],
      },
      {
        label: "Why it's valuable",
        bullets: [
          {
            text: "You understand what is going on, what deserves a closer look and which changes will matter most",
          },
          { text: "Useful for a second opinion, a sense of direction, or a longer-term plan" },
        ],
      },
      {
        label: "Why with Sanative?",
        bullets: [
          { text: "Attention to underlying causes as well as symptoms" },
          { text: "Specific recommendations for you" },
          { text: "A path into further testing or a structured program where it fits" },
        ],
      },
      {
        label: "What's included",
        bullets: [
          { text: "The 30-minute consult" },
          { text: "Review of history, goals and recent results" },
          { text: "Personal recommendations and next steps" },
          { text: "Guidance on testing or programs where appropriate" },
          { text: "A written action plan" },
        ],
      },
      {
        label: "How it works",
        bullets: [
          { text: "The doctor reviews your history, symptoms and priorities" },
          { text: "They identify areas to improve, investigate or support" },
          { text: "You leave with recommendations: testing, lifestyle changes or a program" },
        ],
      },
      {
        label: "Who it's for",
        bullets: [
          { text: "People who want a clearer picture of their health" },
          { text: "People with a particular symptom or concern" },
          { text: "People who want help reading their test results" },
          { text: "People who want a personal plan" },
        ],
      },
    ],
  },
  {
    id: "dexa-scan",
    name: "DEXA Body Composition & Bone Density Scan",
    priceAud: 279,
    category: "scans",
    categoryLabel: CATEGORY_LABEL.scans,
    cardDescription:
      "Go past weight and BMI: measure bone density, muscle and visceral fat to understand fracture risk, metabolic health and strength.",
    image: DEXA_IMAGE,
    headline: "Measure your bones and body composition so you can protect strength as you age.",
    intro:
      "Go past weight and BMI: measure bone density, muscle and visceral fat to understand fracture risk, metabolic health and strength.",
    showAssistantRow: false,
    note: null,
    resources: [],
    sections: [
      {
        label: "What it is",
        bullets: [
          {
            text: "A low-dose X-ray scan measuring bone density, body fat percentage, lean mass and visceral fat",
          },
          { text: "Whole-body and regional figures for fat, muscle and bone" },
          { text: "A baseline for spotting low bone density early and tracking change" },
        ],
      },
      {
        label: "Why it's valuable",
        bullets: [
          {
            text: "Bone and muscle loss can build quietly. A scan can show change before a fracture.",
          },
          {
            text: "Scales and BMI cannot separate fat, muscle and bone. This shows what your weight consists of and whether training and diet are working.",
          },
        ],
      },
      {
        label: "Why with Sanative?",
        bullets: [
          { text: "A scan covering bone density and visceral fat as well as composition" },
          { text: "Results are read with the rest of your Sanative record, not as a standalone file" },
          { text: "A doctor turns the results into a plan for your aim" },
        ],
      },
      {
        label: "What's included",
        bullets: [
          { text: "Full-body scan" },
          { text: "Regional breakdown" },
          { text: "Doctor review of fracture risk, metabolic risk and trends" },
          { text: "Written walkthrough of your results" },
          { text: "Recommendations, including when to re-scan" },
        ],
      },
      {
        label: "How it works",
        bullets: [
          {
            lead: "Testing",
            text: "You lie on a table while the scanner arm passes over. No needles, and little preparation.",
          },
          {
            lead: "Interpretation",
            text: "A doctor reviews the results in the context of your care.",
          },
          {
            lead: "Turnaround time",
            text: "Your care team will tell you when the written walkthrough will be ready.",
          },
          {
            lead: "Action",
            text: "You receive a written breakdown with bone health strategies and when to consider another scan.",
          },
        ],
      },
      {
        label: "Who it's for",
        bullets: [
          { text: "People tracking fat loss, muscle gain or recomposition" },
          {
            text: "People with metabolic risk factors such as central weight gain, pre-diabetes or high blood pressure",
          },
          {
            text: "Older adults, women around or after menopause, and anyone at risk of low bone density or muscle loss",
          },
        ],
      },
      {
        label: "Results",
        bullets: [
          {
            text: "You receive a written walkthrough with recommendations.",
          },
          {
            text: "Results are shared in writing. Your care team will contact you if a finding needs a conversation sooner.",
          },
        ],
      },
      {
        label: "Eligibility",
        bullets: [
          {
            text: "The scan uses a small dose of radiation. Your care team will tell you how often it can be repeated. Tell the team if you are pregnant or think you might be.",
          },
        ],
      },
    ],
  },
  {
    id: "vo2-max",
    name: "VO2 Max & Physical Assessment",
    priceAud: 449,
    category: "other",
    categoryLabel: CATEGORY_LABEL.other,
    cardDescription:
      "A full fitness assessment with a lab-grade VO2 max test, covering cardiovascular fitness, strength, balance and movement.",
    image: VO2_IMAGE,
    headline: "A 90-minute assessment, including VO2 max testing, of how well your body performs.",
    intro:
      "A full fitness assessment with a lab-grade VO2 max test, covering cardiovascular fitness, strength, balance and movement.",
    showAssistantRow: true,
    note: null,
    resources: [],
    sections: [
      {
        label: "What it is",
        bullets: [
          { text: "A 90-minute assessment of aerobic fitness, strength and balance" },
          {
            text: "A VO2 max test giving maximal oxygen uptake and personal heart rate zones, compared with your age and sex",
          },
          { text: "A session at the end to review results and agree next steps" },
        ],
      },
      {
        label: "Why it's valuable",
        bullets: [
          {
            text: "It measures aerobic capacity, strength and balance together, so you can see strengths, weak points and where effort pays off",
          },
          { text: "You learn how to train efficiently and what to prioritise for the years ahead" },
        ],
      },
      {
        label: "Why with Sanative?",
        bullets: [
          { text: "Clinicians turn the numbers into a practical plan tied to your goals" },
          { text: "The assessment is read alongside your medical history" },
          { text: "Repeat testing to track progress" },
        ],
      },
      {
        label: "What's included",
        bullets: [
          { text: "90-minute functional assessment" },
          { text: "VO2 max test with training zones" },
          { text: "Movement analysis for asymmetry and injury risk" },
          { text: "Written assessment report" },
          { text: "Appointment with an exercise practitioner at the end" },
          { text: "Training plan matched to current performance" },
        ],
      },
      {
        label: "How it works",
        bullets: [
          {
            lead: "Testing",
            text: "Single-leg balance, grip strength, isometric mid-thigh pull, isometric squat, push-up assessment and a graded VO2 max test",
          },
          {
            lead: "Interpretation",
            text: "VO2 max, zones, strength, asymmetry and balance are analysed for priorities and risks",
          },
          {
            lead: "Action",
            text: "You leave with how often to train, how hard, and what to work on first",
          },
        ],
      },
      {
        label: "Who it's for",
        bullets: [
          { text: "People who want an objective measure beyond a wearable or gym numbers" },
          {
            text: "People who have plateaued, are entering a new life stage, or want to stay independent as they age",
          },
          { text: "People who want a structured way to reduce fall, injury and cardiovascular risk" },
        ],
      },
      {
        label: "Results",
        bullets: [
          { text: "Reviewed with an exercise practitioner before you leave" },
          { text: "A written report follows" },
        ],
      },
    ],
  },
  {
    id: "nutrition-consult",
    name: "Nutrition Consult",
    priceAud: 249,
    category: "consults",
    categoryLabel: CATEGORY_LABEL.consults,
    cardDescription:
      "A nutrition plan built around your goals and health markers, adjusted to fit how you live.",
    image: NUTRITION_IMAGE,
    headline: "Talk to a Sanative dietitian about what you eat, what you want and what gets in the way.",
    intro: "A nutrition plan built around your goals and health markers, adjusted to fit how you live.",
    showAssistantRow: true,
    note: null,
    resources: [],
    sections: [
      {
        label: "What it is",
        bullets: [
          { text: "A 45-minute session with a Sanative dietitian" },
          { text: "An assessment of your diet and lifestyle against your health markers" },
          { text: "Advice and strategies for your needs and goals" },
          { text: "Support with the habits that make change hard" },
        ],
      },
      {
        label: "Why it's valuable",
        bullets: [
          {
            text: "It goes further than general healthy-eating advice, using your data, preferences and constraints",
          },
          { text: "You leave with realistic steps for energy, body composition, symptoms or performance" },
        ],
      },
      {
        label: "Why with Sanative?",
        bullets: [
          { text: "Diagnostic testing and nutrition support in one place" },
          { text: "Recommendations grounded in current evidence" },
        ],
      },
      {
        label: "What's included",
        bullets: [
          { text: "45-minute one-on-one session" },
          { text: "Review of biomarkers, history and current diet" },
          { text: "Personal nutrition strategy" },
          { text: "Behavioural coaching" },
          { text: "Action plan with next steps" },
        ],
      },
      {
        label: "How it works",
        bullets: [
          { text: "Your data is reviewed first: biomarkers, food diaries and current health issues" },
          {
            text: "Results are interpreted against your goals, diet and lifestyle to find the changes with most effect",
          },
          { text: "You receive a plan covering what to eat and where to focus" },
        ],
      },
      {
        label: "Who it's for",
        bullets: [
          { text: "People who want to improve their health through evidence-based nutrition" },
          { text: "People with a goal such as weight management, muscle gain or sports performance" },
          { text: "People managing a chronic condition or wanting better long-term health" },
        ],
      },
    ],
  },
];

export function serviceById(id: string | null | undefined): ServiceOffering | null {
  if (!id) return null;
  return SERVICE_CATALOGUE.find((service) => service.id === id) ?? null;
}

/** Whole-dollar label, for example $279. */
export function formatServicePrice(amountAud: number): string {
  return `$${amountAud.toLocaleString("en-AU")}`;
}

export function servicePriceAud(
  service: ServiceOffering,
  virginActiveMember = false
): number {
  if (virginActiveMember && service.virginActivePriceAud) return service.virginActivePriceAud;
  return service.priceAud;
}

export function serviceSavingAud(service: ServiceOffering): number | null {
  if (!service.virginActivePriceAud) return null;
  return service.priceAud - service.virginActivePriceAud;
}

export function isPackageServiceId(id: string | null | undefined): boolean {
  return id === HEALTH_CHECK_SERVICE_ID || isSanative360PackageId(id);
}

/** Expand package ids into the clinic services they fulfil. */
export function expandPurchasedServiceIds(ids: readonly string[]): string[] {
  const expanded: string[] = [];
  for (const id of ids) {
    if (!expanded.includes(id)) expanded.push(id);
    const included = serviceById(id)?.includesServiceIds ?? [];
    for (const child of included) {
      if (!expanded.includes(child)) expanded.push(child);
    }
  }
  return expanded;
}

/** Prices for one service or for every service on an action plan. */
export function quoteServices(
  ids: readonly string[],
  options?: { virginActiveMember?: boolean }
): {
  services: ServiceOffering[];
  amountAud: number;
  amountCents: number;
  description: string;
} | null {
  if (ids.length === 0 || ids.length > 12) return null;
  const virginActiveMember = Boolean(options?.virginActiveMember);
  const services: ServiceOffering[] = [];
  for (const id of ids) {
    const service = serviceById(id);
    if (!service || !Number.isInteger(service.priceAud) || service.priceAud < 1) return null;
    services.push(service);
  }
  const amountAud = services.reduce(
    (sum, service) => sum + servicePriceAud(service, virginActiveMember),
    0
  );
  return {
    services,
    amountAud,
    amountCents: amountAud * 100,
    description: services.map((service) => service.name).join(", "),
  };
}

export function serviceIdFromPath(path: string | null | undefined): string | null {
  if (!path) return null;
  const base = MEMBER_ROUTES.services;
  if (path !== base && !path.startsWith(`${base}/`)) return null;
  const rest = path.slice(base.length + 1).split(/[?#]/)[0] ?? "";
  if (!rest || rest.includes("/")) return null;
  try {
    return decodeURIComponent(rest);
  } catch {
    return null;
  }
}

export function assistantLabel(serviceName: string): string {
  return `Tell me about the ${serviceName}`;
}

export function filterServices(
  services: readonly ServiceOffering[],
  category: ServiceFilter,
  query: string
): ServiceOffering[] {
  const needle = query.trim().toLowerCase();
  return services.filter((service) => {
    if (category !== "all" && service.category !== category) return false;
    if (!needle) return true;
    const haystack = [service.name, service.cardDescription, service.headline, service.categoryLabel]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export const RESOURCE_ROW_COUNT = 2;

export function resourceOverflow(count: number): number {
  return Math.max(0, count - RESOURCE_ROW_COUNT);
}

export const ZOOM_STEPS = [1, 1.25, 1.5, 2] as const;

export function stepZoom(current: number, direction: "in" | "out"): number {
  const index = ZOOM_STEPS.indexOf(current as (typeof ZOOM_STEPS)[number]);
  const at = index === -1 ? 0 : index;
  const next = direction === "in" ? Math.min(ZOOM_STEPS.length - 1, at + 1) : Math.max(0, at - 1);
  return ZOOM_STEPS[next];
}
