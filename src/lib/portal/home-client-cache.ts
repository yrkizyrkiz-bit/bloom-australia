import type { BiomarkerSummary } from "@/lib/biomarkers/status";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import type { MemberCareJourney } from "@/lib/portal/care-journey";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";
import type { HealthCheckMembershipStatus } from "@/lib/portal/health-check-membership-shared";
import type { ConsultFulfilmentStatus } from "@/lib/portal/consult-fulfilment-shared";
import type { MemberLoop } from "@/lib/portal/member-loop";
import type { MemberLeadOverride } from "@/lib/portal/next-step-override";
import type { PlanLevel } from "@/lib/portal/plan-level";
export type HomeGoalCard = {
  id: string;
  plainEnglish: string;
};

const HOME_CACHE_KEY = "sanative_portal_home_v3";
const CACHE_TTL_MS = 5 * 60 * 1000;

export type PortalHomeStats = {
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    subscriptionStatus: string;
    memberSince: string;
  };
  healthScore: any;
  biologicalAge: any;
  biomarkerSummary?: BiomarkerSummary;
  biomarkerResults: any[];
};

export type PortalHomePayload = {
  stats: PortalHomeStats;
  journey: MemberCareJourney | null;
  dexa: DexaFulfilmentStatus | null;
  vo2: Vo2FulfilmentStatus | null;
  healthCheck?: HealthCheckMembershipStatus | null;
  goals?: HomeGoalCard[];
  doctorConsult?: ConsultFulfilmentStatus | null;
  nutritionConsult?: ConsultFulfilmentStatus | null;
  /** Which package the member is on. Optional: payloads cached before this field existed stay valid. */
  plan?: PlanLevel | null;
  /** Where the member stands in Discover, Restore, Optimise, Prevent. */
  loop?: MemberLoop | null;
  /** What a doctor has asked this member to do first, if anything. */
  nextStepOverride?: MemberLeadOverride | null;
};

function isHomePayload(value: unknown): value is PortalHomePayload {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<PortalHomePayload>;
  return Boolean(candidate.stats && typeof candidate.stats === "object");
}

export function readPortalHomeCache(): PortalHomePayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(HOME_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; value: PortalHomePayload };
    if (!isHomePayload(parsed?.value) || Date.now() - parsed.at > CACHE_TTL_MS) return null;
    return parsed.value;
  } catch {
    return null;
  }
}

export function writePortalHomeCache(payload: PortalHomePayload) {
  try {
    sessionStorage.setItem(HOME_CACHE_KEY, JSON.stringify({ at: Date.now(), value: payload }));
  } catch {
    /* ignore quota */
  }
}

let inflightHome: Promise<PortalHomePayload | null> | null = null;

/** Shared Home fetch so login warmup and the Home page do not start two requests. */
export function fetchPortalHome(force = false): Promise<PortalHomePayload | null> {
  if (inflightHome) return inflightHome;
  if (!force) {
    const cached = readPortalHomeCache();
    if (cached) return Promise.resolve(cached);
  }

  inflightHome = (async () => {
    try {
      const res = await fetch("/api/portal/home", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as unknown;
      if (!isHomePayload(data)) return null;
      writePortalHomeCache(data);
      return data;
    } catch {
      return null;
    } finally {
      inflightHome = null;
    }
  })();

  return inflightHome;
}

/** Warm the Home function and stash the payload before the member lands on Home. */
export function prefetchPortalHome(): Promise<void> {
  return fetchPortalHome(true).then(() => undefined);
}
