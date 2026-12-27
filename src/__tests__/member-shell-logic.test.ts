import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bloodPanelConfig } from "@/data/bloodPanelConfig";
import { getBiomarkerById } from "@/data/biomarkers";
import { biomarkerPlainName } from "@/lib/biomarker-patient-copy";
import { MARKER_PARAM, ORGAN_PAGES, organRoute } from "@/lib/portal/navigation";
import { parseMarkerParam, withMarkerParam } from "@/lib/portal/marker-link";
import {
  DEFAULT_SEARCH_LIMIT,
  buildSearchIndex,
  groupSearchResults,
  normaliseSearchText,
  searchPortal,
  type SearchableMarker,
} from "@/lib/portal/search";
import {
  SIDEBAR_COOKIE,
  parseSidebarCollapsed,
  parseSidebarCookie,
  readSidebarCollapsed,
  readSidebarCookie,
  sidebarCookieString,
  syncSidebarCookie,
  serialiseSidebarCollapsed,
  sidebarPreferenceKey,
  writeSidebarCollapsed,
} from "@/lib/portal/sidebar-preference";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

const MARKERS: SearchableMarker[] = (() => {
  const seen = new Set<string>();
  const markers: SearchableMarker[] = [];
  for (const category of Object.values(bloodPanelConfig)) {
    for (const marker of category.biomarkers) {
      if (seen.has(marker.id)) continue;
      seen.add(marker.id);
      markers.push({
        id: marker.id,
        name: marker.name,
        shortName: marker.shortName,
        commonName: biomarkerPlainName(marker.id),
        fullName: getBiomarkerById(marker.id)?.name ?? null,
      });
    }
  }
  return markers;
})();

const SERVICES = [
  { id: "WEIGHT_MANAGEMENT", label: "Weight Management", description: "Doctor-led programs", href: "/dashboard/services" },
  { id: "supplements", label: "Supplements & Vitamins", description: "Clinician-curated nutrition", href: "/dashboard/supplements" },
];

const fullIndex = buildSearchIndex({ access: { hasHealthResults: true }, markers: MARKERS, services: SERVICES });
const limitedIndex = buildSearchIndex({ access: { hasHealthResults: false }, markers: MARKERS, services: SERVICES });

describe("search text", () => {
  it("ignores case, accents and punctuation", () => {
    expect(normaliseSearchText("  Vitamin-D (25-OH) ")).toBe("vitamin d 25 oh");
    expect(normaliseSearchText("Crème Brûlée")).toBe("creme brulee");
    expect(normaliseSearchText("")).toBe("");
    expect(normaliseSearchText(null)).toBe("");
    expect(normaliseSearchText("***")).toBe("");
  });
});

describe("search index", () => {
  it("gives every entry a unique id and a portal address", () => {
    expect(new Set(fullIndex.map((entry) => entry.id)).size).toBe(fullIndex.length);
    for (const entry of fullIndex) {
      expect(entry.href.startsWith("/dashboard")).toBe(true);
      expect(entry.title.trim().length).toBeGreaterThan(0);
    }
  });

  it("lists each catalogue biomarker once, linked to its own drawer", () => {
    const markers = fullIndex.filter((entry) => entry.group === "biomarkers");
    expect(markers.length).toBe(MARKERS.length);
    for (const marker of markers) {
      const id = marker.id.replace(/^marker:/, "");
      expect(marker.href).toBe(`/dashboard/health/biomarkers?${MARKER_PARAM}=${id}`);
    }
  });

  it("offers no biomarkers or health pages to a member without results access", () => {
    expect(limitedIndex.some((entry) => entry.group === "biomarkers")).toBe(false);
    expect(limitedIndex.some((entry) => entry.href.startsWith("/dashboard/health"))).toBe(false);
    expect(limitedIndex.some((entry) => entry.href === "/dashboard")).toBe(false);
    expect(limitedIndex.some((entry) => entry.title === "The Clinic")).toBe(true);
    expect(limitedIndex.some((entry) => entry.title === "Account settings")).toBe(true);
  });

  it("leaves out organ pages that are held back", () => {
    for (const organ of ORGAN_PAGES) {
      const listed = fullIndex.some((entry) => entry.href === organRoute(organ.slug));
      expect(listed).toBe(organ.listed);
    }
  });

  it("drops repeated markers and services", () => {
    const index = buildSearchIndex({
      access: { hasHealthResults: true },
      markers: [
        { id: "tsh", name: "TSH" },
        { id: "tsh", name: "TSH again" },
        { id: "", name: "No id" },
      ],
      services: [SERVICES[0], SERVICES[0]],
    });
    expect(index.filter((entry) => entry.group === "biomarkers").length).toBe(1);
    expect(index.filter((entry) => entry.group === "services").length).toBe(1);
  });
});

describe("searching", () => {
  it("returns nothing for an empty query or a zero limit", () => {
    expect(searchPortal(fullIndex, "")).toEqual([]);
    expect(searchPortal(fullIndex, "   ")).toEqual([]);
    expect(searchPortal(fullIndex, null)).toEqual([]);
    expect(searchPortal(fullIndex, "ldl", 0)).toEqual([]);
  });

  it("finds a biomarker by name, short code and id", () => {
    expect(searchPortal(fullIndex, "ferritin")[0].title.toLowerCase()).toContain("ferritin");
    expect(searchPortal(fullIndex, "TSH")[0].id).toBe("marker:tsh");
    expect(searchPortal(fullIndex, "fasting glucose")[0].id).toBe("marker:glucose");
    expect(searchPortal(fullIndex, "hba1c").some((result) => result.id === "marker:hba1c")).toBe(true);
  });

  it("finds a marker by the words a member would use, not only its lab code", () => {
    const ids = (query: string) => searchPortal(fullIndex, query, 50).map((result) => result.id);
    expect(ids("thyroid")).toEqual(expect.arrayContaining(["marker:tsh", "marker:free_t4", "marker:free_t3"]));
    expect(ids("thyroid stimulating hormone")[0]).toBe("marker:tsh");
    expect(ids("sugar")).toEqual(expect.arrayContaining(["marker:glucose", "marker:hba1c"]));
    expect(ids("bad cholesterol")).toContain("marker:ldl_cholesterol");
    expect(ids("alanine")).toContain("marker:alt");
    expect(ids("stored iron")).toContain("marker:ferritin");
  });

  it("shows the everyday name under a marker, or its spelled-out name when it has none", () => {
    const entry = (id: string) => fullIndex.find((item) => item.id === `marker:${id}`)!;
    expect(entry("tsh").title).toBe("TSH");
    expect(entry("tsh").subtitle).toBe(biomarkerPlainName("tsh"));
    expect(entry("fsh").subtitle).toBe(getBiomarkerById("fsh")!.name);
    // nothing is repeated when the two names are the same
    const same = buildSearchIndex({
      access: { hasHealthResults: true },
      markers: [{ id: "ferritin", name: "Ferritin", fullName: "ferritin" }],
    });
    expect(same.find((item) => item.id === "marker:ferritin")!.subtitle).toBeUndefined();
  });

  it("every marker search can open is one the Biomarkers page can show", () => {
    // The drawer needs both the panel entry and the catalogue definition.
    for (const marker of MARKERS) {
      expect(getBiomarkerById(marker.id), marker.id).toBeTruthy();
      expect(parseMarkerParam(marker.id), marker.id).toBe(marker.id);
    }
  });

  it("finds pages and services", () => {
    expect(searchPortal(fullIndex, "plans")[0].href).toBe("/dashboard/plans");
    expect(searchPortal(fullIndex, "billing")[0].href).toBe("/dashboard/billing");
    expect(searchPortal(fullIndex, "history").some((r) => r.href === "/dashboard/reports/trends")).toBe(true);
    expect(searchPortal(fullIndex, "weight")[0].href).toBe("/dashboard/services");
    expect(searchPortal(fullIndex, "liver").some((r) => r.href === "/dashboard/health/organs/liver")).toBe(true);
  });

  it("needs every word of the query to match", () => {
    expect(searchPortal(fullIndex, "ferritin zzzz")).toEqual([]);
    expect(searchPortal(fullIndex, "qqqqqq")).toEqual([]);
  });

  it("puts an exact name ahead of a partial one", () => {
    const results = searchPortal(fullIndex, "health");
    expect(results[0].title).toBe("Health");
  });

  it("is not thrown by punctuation or very long input", () => {
    expect(() => searchPortal(fullIndex, "((([[[**")).not.toThrow();
    expect(searchPortal(fullIndex, "((([[[**")).toEqual([]);
    expect(() => searchPortal(fullIndex, "ldl ".repeat(500))).not.toThrow();
  });

  it("respects the limit", () => {
    expect(searchPortal(fullIndex, "a").length).toBeLessThanOrEqual(DEFAULT_SEARCH_LIMIT);
    expect(searchPortal(fullIndex, "a", 3).length).toBeLessThanOrEqual(3);
  });

  it("groups results in a fixed order without losing any", () => {
    const results = searchPortal(fullIndex, "liver", 50);
    const sections = groupSearchResults(results);
    expect(sections.flatMap((section) => section.results).length).toBe(results.length);
    const order = sections.map((section) => section.group);
    expect(order).toEqual(["pages", "biomarkers", "services"].filter((group) => order.includes(group as never)));
    expect(groupSearchResults([])).toEqual([]);
  });

  it("never searches a member's results or messages", () => {
    const source = read("src/lib/portal/search.ts") + read("src/components/portal/shell/MemberSearch.tsx");
    expect(source).not.toMatch(/fetch\(|useBiomarkerResults|prisma/);
  });
});

describe("biomarker drawer link", () => {
  it("adds, replaces and removes the marker while keeping other filters", () => {
    expect(withMarkerParam("/dashboard/health/biomarkers", "", "ldl_cholesterol")).toBe(
      "/dashboard/health/biomarkers?marker=ldl_cholesterol"
    );
    expect(withMarkerParam("/dashboard/health/biomarkers", "category=heart", "tsh")).toBe(
      "/dashboard/health/biomarkers?category=heart&marker=tsh"
    );
    expect(withMarkerParam("/dashboard/health/biomarkers", "?category=heart&marker=tsh", "glucose")).toBe(
      "/dashboard/health/biomarkers?category=heart&marker=glucose"
    );
    expect(withMarkerParam("/dashboard/health/biomarkers", "category=heart&marker=tsh", null)).toBe(
      "/dashboard/health/biomarkers?category=heart"
    );
    expect(withMarkerParam("/dashboard/health/biomarkers", "marker=tsh", null)).toBe("/dashboard/health/biomarkers");
    expect(withMarkerParam("/dashboard/health/biomarkers", null, "  ")).toBe("/dashboard/health/biomarkers");
  });

  it("accepts catalogue ids and rejects anything else", () => {
    for (const marker of MARKERS) {
      expect(parseMarkerParam(marker.id), marker.id).toBe(marker.id);
    }
    expect(parseMarkerParam("LDL_Cholesterol")).toBe("ldl_cholesterol");
    expect(parseMarkerParam(" tsh ")).toBe("tsh");
    for (const bad of ["", null, undefined, "../admin", "tsh;drop", "<script>", "a".repeat(65), "_tsh", "ldl cholesterol"]) {
      expect(parseMarkerParam(bad as string | null | undefined)).toBeNull();
    }
  });

  it("the Biomarkers page opens and closes its drawer through the address", () => {
    const page = read("src/app/dashboard/health/biomarkers/page.tsx");
    expect(page).toContain("useMarkerParam()");
    expect(page).toContain("openMarker(biomarkerDef.id)");
    expect(page).toContain("onOpenChange={(open) => !open && closeMarker()}");
    expect(page).not.toContain("setSelectedBiomarker");
    const hook = read("src/components/portal/shell/useMarkerParam.ts");
    // Opening adds a history entry; closing steps back over it.
    expect(hook).toContain("router.push(href, { scroll: false })");
    expect(hook).toContain("router.back()");
  });
});

describe("sidebar preference", () => {
  function fakeStorage(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    return {
      data,
      getItem: (key: string) => (data.has(key) ? data.get(key)! : null),
      setItem: (key: string, value: string) => void data.set(key, value),
    };
  }

  it("keeps one entry per member", () => {
    expect(sidebarPreferenceKey("abc")).not.toBe(sidebarPreferenceKey("xyz"));
    expect(sidebarPreferenceKey("abc")).toContain("abc");
    expect(sidebarPreferenceKey("  ")).toBe(sidebarPreferenceKey(null));
  });

  it("treats only a stored 1 as collapsed", () => {
    expect(parseSidebarCollapsed("1")).toBe(true);
    for (const other of ["0", "", "true", "yes", null, undefined]) {
      expect(parseSidebarCollapsed(other)).toBe(false);
    }
    expect(parseSidebarCollapsed(serialiseSidebarCollapsed(true))).toBe(true);
    expect(parseSidebarCollapsed(serialiseSidebarCollapsed(false))).toBe(false);
  });

  it("saves and reads back each member's choice separately", () => {
    const storage = fakeStorage();
    expect(readSidebarCollapsed("a", storage)).toBe(false);
    expect(writeSidebarCollapsed("a", true, storage)).toBe(true);
    expect(readSidebarCollapsed("a", storage)).toBe(true);
    expect(readSidebarCollapsed("b", storage)).toBe(false);
    writeSidebarCollapsed("a", false, storage);
    expect(readSidebarCollapsed("a", storage)).toBe(false);
  });

  it("falls back to the wide sidebar when storage is missing or fails", () => {
    expect(readSidebarCollapsed("a", null)).toBe(false);
    expect(writeSidebarCollapsed("a", true, null)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(readSidebarCollapsed("a", broken)).toBe(false);
    expect(writeSidebarCollapsed("a", true, broken)).toBe(false);
  });
});

describe("sidebar on first paint", () => {
  it("treats only a cookie value of 1 as collapsed", () => {
    expect(parseSidebarCookie("1")).toBe(true);
    for (const other of ["0", "", "true", "1 ", "11", null, undefined]) {
      expect(parseSidebarCookie(other)).toBe(false);
    }
  });

  it("writes a cookie limited to the member portal that holds nothing about the member", () => {
    const cookie = sidebarCookieString(true, true);
    expect(cookie.startsWith(`${SIDEBAR_COOKIE}=1`)).toBe(true);
    expect(cookie).toContain("Path=/dashboard");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Secure");
    expect(cookie).toMatch(/Max-Age=\d+/);
    expect(sidebarCookieString(false, false)).not.toContain("Secure");
    expect(sidebarCookieString(false, false).startsWith(`${SIDEBAR_COOKIE}=0`)).toBe(true);
    // The value is 1 or 0: no member id, name or email can end up in it.
    expect(sidebarCookieString.length).toBe(2);
  });

  it("finds its own cookie among others", () => {
    expect(readSidebarCookie(`a=b; ${SIDEBAR_COOKIE}=1; c=d`)).toBe("1");
    expect(readSidebarCookie(`${SIDEBAR_COOKIE}=0`)).toBe("0");
    expect(readSidebarCookie(`not_${SIDEBAR_COOKIE}=1`)).toBeNull();
    expect(readSidebarCookie(`${SIDEBAR_COOKIE}x=1`)).toBeNull();
    expect(readSidebarCookie("")).toBeNull();
    expect(readSidebarCookie(null)).toBeNull();
  });

  it("does nothing outside a browser and never throws", () => {
    expect(() => syncSidebarCookie(true)).not.toThrow();
  });

  it("writes the cookie only when it is out of step", () => {
    const writes: string[] = [];
    let jar = "";
    const fakeDocument = {
      get cookie() {
        return jar;
      },
      set cookie(value: string) {
        writes.push(value);
        jar = value.split(";")[0];
      },
    };
    const globals = globalThis as { document?: unknown };
    const before = globals.document;
    globals.document = fakeDocument;
    try {
      syncSidebarCookie(true);
      syncSidebarCookie(true);
      expect(writes).toHaveLength(1);
      expect(readSidebarCookie(jar)).toBe("1");
      syncSidebarCookie(false);
      expect(writes).toHaveLength(2);
      expect(readSidebarCookie(jar)).toBe("0");
    } finally {
      globals.document = before;
    }
  });

  it("survives a browser that refuses cookies", () => {
    const globals = globalThis as { document?: unknown };
    const before = globals.document;
    globals.document = {
      get cookie(): string {
        throw new Error("blocked");
      },
    };
    try {
      expect(() => syncSidebarCookie(true)).not.toThrow();
    } finally {
      globals.document = before;
    }
  });

  it("the server draws the sidebar from the cookie and hands it to the shell", () => {
    const layout = read("src/app/dashboard/layout.tsx");
    expect(layout).toContain("parseSidebarCookie(cookieStore.get(SIDEBAR_COOKIE)?.value)");
    expect(layout).toContain("initialSidebarCollapsed={initialSidebarCollapsed}");
    const client = read("src/app/dashboard/DashboardLayoutClient.tsx");
    expect(client).toMatch(/<MemberShell\s+initialSidebarCollapsed=\{initialSidebarCollapsed\}/);
    const shell = read("src/components/portal/shell/MemberShell.tsx");
    expect(shell).toContain("useSidebarCollapsed(nav.user?.id, initialSidebarCollapsed)");
    const hook = read("src/components/portal/shell/useMemberNav.ts");
    // What the server drew is what the browser starts from.
    expect(hook).toContain("() => initialCollapsed");
    expect(hook).toContain("syncSidebarCookie(collapsed)");
  });
});
