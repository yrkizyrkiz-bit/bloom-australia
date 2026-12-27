import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchPortalHome,
  prefetchPortalHome,
  readPortalHomeCache,
  writePortalHomeCache,
  type PortalHomePayload,
} from "@/lib/portal/home-client-cache";
import { MEMBER_WARM_ROUTES } from "@/lib/portal/warm-member-portal";

const ROOT = process.cwd();

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

const payload: PortalHomePayload = {
  stats: {
    user: {
      id: "member-1",
      firstName: "Maria",
      lastName: "Claire",
      email: "member@example.com",
      subscriptionStatus: "ACTIVE",
      memberSince: "2026-01-01T00:00:00.000Z",
    },
    healthScore: null,
    biologicalAge: { biologicalAge: 36, chronologicalAge: 40 },
    biomarkerResults: [],
  },
  journey: null,
  dexa: null,
  vo2: null,
};

function installSessionStorage() {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("window", { sessionStorage: storage });
}

beforeEach(() => {
  installSessionStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("portal home cache", () => {
  it("returns a fresh Home payload and ignores a stale one", () => {
    writePortalHomeCache(payload);
    expect(readPortalHomeCache()?.stats.user.firstName).toBe("Maria");

    sessionStorage.setItem(
      "sanative_portal_home_v1",
      JSON.stringify({ at: Date.now() - 6 * 60 * 1000, value: payload })
    );
    expect(readPortalHomeCache()).toBeNull();
  });

  it("reuses the cached payload unless a refresh is forced", async () => {
    writePortalHomeCache(payload);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPortalHome(false)).resolves.toEqual(payload);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stores the Home payload after a network fetch", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => payload,
      })
    );

    await prefetchPortalHome();
    expect(readPortalHomeCache()?.stats.biologicalAge?.biologicalAge).toBe(36);
  });
});

describe("member first-load warmup", () => {
  it("Home reads one combined payload and does not fetch biomarkers again", () => {
    const page = read("src/app/dashboard/page.tsx");
    expect(page).toContain("usePortalHome");
    expect(page).toContain("useSeedBiomarkerSummary");
    expect(page).not.toContain("useDashboardStats");
    expect(page).not.toContain("useBiomarkerSummary");

    const lead = read("src/components/portal/overview/OverviewLead.tsx");
    expect(lead).not.toContain("/api/portal/journey");
    expect(lead).not.toContain("/api/portal/dexa/fulfilment");
    expect(lead).not.toContain("/api/portal/vo2/fulfilment");
  });

  it("login and the member shell warm the main pages", () => {
    expect(read("src/app/login/page.tsx")).toContain("warmMemberPortalAfterLogin");
    expect(read("src/components/portal/shell/MemberShell.tsx")).toContain("warmMemberPortalInShell");
    expect(MEMBER_WARM_ROUTES).toEqual([
      "/dashboard",
      "/dashboard/health/biomarkers",
      "/dashboard/timeline",
      "/dashboard/plans",
      "/dashboard/services",
      "/dashboard/reports",
    ]);
  });
});
