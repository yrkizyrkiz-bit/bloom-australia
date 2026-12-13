import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isWearablesConfigured, resolveJunctionConfig } from "@/lib/wearables/config";
import {
  hasActiveWearablesConsent,
  WEARABLES_CONSENT_LABEL,
  WEARABLES_CONSENT_POINTS,
  WEARABLES_CONSENT_TYPE,
  WEARABLES_CONSENT_VERSION,
  WEARABLES_WITHDRAWAL_TYPE,
} from "@/lib/wearables/consent";
import { createJunctionClient, JunctionError } from "@/lib/wearables/junction";
import {
  WEARABLE_BRANDS,
  connectReturnNotice,
  pickReturnOrigin,
} from "@/lib/wearables/connect-flow";
import { isTrustedLinkUrl } from "@/lib/wearables/link-url";
import {
  buildWearableSummary,
  chartBarHeights,
  formatSleep,
  formatSteps,
  lastDays,
  parseConnectedDevices,
  parseProviderSlug,
  sleepMinutesOf,
} from "@/lib/wearables/summary";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe("switching wearables on", () => {
  it("reads environment and region from the key, so they cannot disagree", () => {
    expect(resolveJunctionConfig("sk_us_abcdefgh12345678")).toMatchObject({
      environment: "sandbox",
      region: "us",
      baseUrl: "https://api.sandbox.us.junction.com",
    });
    expect(resolveJunctionConfig("pk_eu_abcdefgh12345678")).toMatchObject({
      environment: "production",
      region: "eu",
      baseUrl: "https://api.eu.junction.com",
    });
    expect(resolveJunctionConfig(" sk_eu_abcdefgh12345678 ")?.baseUrl).toBe("https://api.sandbox.eu.junction.com");
    expect(resolveJunctionConfig("pk_us_abcdefgh12345678")?.baseUrl).toBe("https://api.us.junction.com");
  });

  it("stays off without a usable key", () => {
    for (const bad of [undefined, null, "", "   ", "changeme", "sk_au_abcdefgh12345678", "sk_us_", "sk_us_short", "pk_us_has space here"]) {
      expect(resolveJunctionConfig(bad)).toBeNull();
    }
  });

  it("is off in this environment unless a key has been added", () => {
    expect(isWearablesConfigured()).toBe(resolveJunctionConfig(process.env.JUNCTION_API_KEY) !== null);
  });
});

describe("consent", () => {
  const yes = (acceptedAt: string, consentVersion = WEARABLES_CONSENT_VERSION) => ({
    consentType: WEARABLES_CONSENT_TYPE,
    consentVersion,
    acceptedAt,
  });
  const no = (acceptedAt: string) => ({
    consentType: WEARABLES_WITHDRAWAL_TYPE,
    consentVersion: WEARABLES_CONSENT_VERSION,
    acceptedAt,
  });

  it("is absent until the member agrees", () => {
    expect(hasActiveWearablesConsent([])).toBe(false);
    expect(hasActiveWearablesConsent([{ consentType: "PRE_PAYMENT", consentVersion: "x", acceptedAt: "2026-12-01" }])).toBe(false);
  });

  it("follows the member's most recent choice, whatever order the rows come in", () => {
    expect(hasActiveWearablesConsent([yes("2026-12-01T00:00:00Z")])).toBe(true);
    expect(hasActiveWearablesConsent([yes("2026-12-01T00:00:00Z"), no("2026-12-02T00:00:00Z")])).toBe(false);
    expect(hasActiveWearablesConsent([no("2026-12-02T00:00:00Z"), yes("2026-12-01T00:00:00Z")])).toBe(false);
    expect(
      hasActiveWearablesConsent([yes("2026-12-01T00:00:00Z"), no("2026-12-02T00:00:00Z"), yes("2026-12-03T00:00:00Z")])
    ).toBe(true);
  });

  it("asks again when the wording has changed", () => {
    expect(hasActiveWearablesConsent([yes("2026-12-01T00:00:00Z", "2025-01-01")])).toBe(false);
  });

  it("ignores a row with a broken date rather than trusting it", () => {
    expect(hasActiveWearablesConsent([yes("not a date")])).toBe(false);
  });

  it("says what is collected, that it goes overseas, how to stop, and that it is not medical-grade", () => {
    const text = [WEARABLES_CONSENT_LABEL, ...WEARABLES_CONSENT_POINTS].join(" ");
    expect(text).toMatch(/steps/i);
    expect(text).toMatch(/resting heart rate/i);
    expect(text).toMatch(/sleep/i);
    expect(text).toMatch(/outside Australia|overseas/i);
    expect(text).toMatch(/withdraw/i);
    expect(text).toMatch(/not medical-grade/i);
    expect(text).not.toMatch(/diagnos(e|is) (your|you)|treat your/i);
  });
});

describe("seven-day summary", () => {
  it("covers the seven days ending today, oldest first, across a month boundary", () => {
    expect(lastDays("2026-12-03")).toEqual([
      "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03",
    ]);
    expect(lastDays("2028-03-01", 2)).toEqual(["2028-02-29", "2028-03-01"]);
    expect(lastDays("nonsense")).toEqual([]);
  });

  const END = "2026-12-12";

  it("shows no reading, not zero, for a day with no data", () => {
    const summary = buildWearableSummary({ endDate: END, activity: [], sleep: [] });
    expect(summary.days).toHaveLength(7);
    expect(summary.days.every((day) => day.steps === null && day.restingHeartRate === null && day.sleepMinutes === null)).toBe(true);
    expect(summary.hasAnyData).toBe(false);
    expect(summary.steps).toEqual({ latest: null, latestDate: null, average: null, daysWithData: 0 });
    expect(summary.days[6]).toMatchObject({ date: END, weekday: "Sat", label: "Sat 12 Dec" });
  });

  it("does not double-count a day reported by two devices", () => {
    const summary = buildWearableSummary({
      endDate: END,
      activity: [
        { calendar_date: END, steps: 8000 },
        { calendar_date: END, steps: 9500 },
        { calendar_date: "2026-12-11", steps: 4000 },
      ],
    });
    expect(summary.days[6].steps).toBe(9500);
    expect(summary.steps).toEqual({ latest: 9500, latestDate: END, average: 6750, daysWithData: 2 });
  });

  it("prefers the overnight resting heart rate and averages two readings", () => {
    const summary = buildWearableSummary({
      endDate: END,
      activity: [
        { calendar_date: END, heart_rate: { resting_bpm: 70 } },
        { calendar_date: "2026-12-11", heart_rate: { resting_bpm: 64 } },
      ],
      sleep: [
        { calendar_date: END, type: "long_sleep", hr_resting: 56, light: 10000, rem: 5000, deep: 5000 },
        { calendar_date: END, type: "long_sleep", hr_resting: 58, light: 10000, rem: 5000, deep: 5000 },
      ],
    });
    expect(summary.days[6].restingHeartRate).toBe(57);
    expect(summary.days[5].restingHeartRate).toBe(64);
  });

  it("works out time asleep from stages, then totals, then time in bed less time awake", () => {
    expect(sleepMinutesOf({ light: 14400, rem: 5400, deep: 5400 })).toBe(420);
    expect(sleepMinutesOf({ total: 25200 })).toBe(420);
    expect(sleepMinutesOf({ duration: 28800, awake: 3600 })).toBe(420);
    expect(sleepMinutesOf({ duration: 3600, awake: 3600 })).toBeNull();
    expect(sleepMinutesOf({})).toBeNull();
    expect(sleepMinutesOf({ total: 90000 })).toBeNull();
  });

  it("leaves naps out and takes the longer night when two devices report one", () => {
    const summary = buildWearableSummary({
      endDate: END,
      sleep: [
        { calendar_date: END, type: "long_sleep", total: 25200 },
        { calendar_date: END, type: "long_sleep", total: 24000 },
        { calendar_date: END, type: "short_sleep", total: 3600 },
        { calendar_date: END, type: "acknowledged_nap", total: 1800 },
        { calendar_date: "2026-12-11", type: "acknowledged_nap", total: 1800 },
      ],
    });
    expect(summary.days[6].sleepMinutes).toBe(420);
    expect(summary.days[5].sleepMinutes).toBeNull();
  });

  it("drops implausible or malformed readings instead of showing them", () => {
    const summary = buildWearableSummary({
      endDate: END,
      activity: [
        { calendar_date: END, steps: -5 },
        { calendar_date: END, steps: 9_000_000 },
        { calendar_date: END, steps: "12000" },
        { calendar_date: END, heart_rate: { resting_bpm: 400 } },
        { calendar_date: END, heart_rate: null },
        { calendar_date: "12/12/2026", steps: 5000 },
        { calendar_date: "2026-10-01", steps: 5000 },
        null as never,
        "junk" as never,
      ],
      sleep: [{ calendar_date: END, type: "long_sleep", hr_resting: 5, total: -1 }],
    });
    expect(summary.hasAnyData).toBe(false);
  });

  it("formats steps and sleep for reading", () => {
    expect(formatSteps(12345)).toBe("12,345");
    expect(formatSteps(null)).toBe("");
    expect(formatSleep(445)).toBe("7 h 25 min");
    expect(formatSleep(420)).toBe("7 h");
    expect(formatSleep(45)).toBe("45 min");
    expect(formatSleep(null)).toBe("");
  });

  it("draws steps from zero and heart rate within its own band", () => {
    expect(chartBarHeights([5000, null, 10000], { fromZero: true })).toEqual([50, null, 100]);
    expect(chartBarHeights([0, 10000], { fromZero: true })).toEqual([4, 100]);
    const heart = chartBarHeights([56, 60, null, 58], { fromZero: false });
    expect(heart[2]).toBeNull();
    expect(heart[1]).toBe(100);
    expect(heart[0]!).toBeGreaterThan(4);
    expect(heart[0]!).toBeLessThan(heart[3]!);
    expect(chartBarHeights([null, null], { fromZero: true })).toEqual([null, null]);
    expect(chartBarHeights([0, 0], { fromZero: true })).toEqual([100, 100]);
  });
});

describe("connected devices", () => {
  it("keeps the name, slug, status and date and nothing else", () => {
    const devices = parseConnectedDevices({
      providers: [
        { name: "Oura", slug: "oura", logo: "https://x/y.png", status: "connected", created_on: "2026-11-01T02:00:00+00:00", resource_availability: {} },
        { name: "Garmin", slug: "garmin", status: "error", created_on: "bad" },
        { name: "Oura again", slug: "oura", status: "connected" },
        { name: "Bad", slug: "../../etc", status: "connected" },
        { slug: "fitbit", status: "connected" },
        null,
      ],
    });
    expect(devices).toEqual([
      { slug: "fitbit", name: "fitbit", connected: true, connectedOn: null },
      { slug: "garmin", name: "Garmin", connected: false, connectedOn: null },
      { slug: "oura", name: "Oura", connected: true, connectedOn: "2026-11-01T02:00:00.000Z" },
    ]);
  });

  it("copes with anything else the service might send", () => {
    for (const payload of [null, undefined, "x", 5, {}, { providers: "x" }, { providers: null }]) {
      expect(parseConnectedDevices(payload)).toEqual([]);
    }
  });

  it("only lets a plain provider name into a request path", () => {
    expect(parseProviderSlug("oura")).toBe("oura");
    expect(parseProviderSlug(" Whoop_V2 ")).toBe("whoop_v2");
    for (const bad of [null, 5, "", "../x", "a/b", "a b", "a?b=c", "_x", "x".repeat(60)]) {
      expect(parseProviderSlug(bad)).toBeNull();
    }
  });
});

describe("the hosted connection page", () => {
  it("is only followed when it is the device service's own https address", () => {
    expect(isTrustedLinkUrl("https://link.tryvital.io/?token=abc&env=sandbox&region=us")).toBe(true);
    expect(isTrustedLinkUrl("https://link.junction.com/?token=abc")).toBe(true);
    expect(isTrustedLinkUrl("https://junction.com/link")).toBe(true);
    for (const bad of [
      "http://link.tryvital.io/?token=abc",
      "https://evil.example/?next=link.tryvital.io",
      "https://tryvital.io.evil.example/",
      "https://eviljunction.com/",
      "https://user:pass@link.junction.com/",
      "javascript:alert(1)",
      "//link.tryvital.io",
      "",
      null,
      undefined,
      42,
    ]) {
      expect(isTrustedLinkUrl(bad), String(bad)).toBe(false);
    }
  });
});

describe("the hand-over and the way back", () => {
  it("offers wearable brands only, never glucose monitors, blood-pressure cuffs or apps", () => {
    expect(WEARABLE_BRANDS.length).toBeGreaterThan(0);
    for (const brand of WEARABLE_BRANDS) expect(parseProviderSlug(brand)).toBe(brand);
    expect(new Set(WEARABLE_BRANDS).size).toBe(WEARABLE_BRANDS.length);
    for (const other of [
      "dexcom", "dexcom_v3", "freestyle_libre", "freestyle_libre_ble", "omron", "omron_ble", "beurer_api",
      "cronometer", "my_fitness_pal_v2", "peloton", "zwift", "wahoo", "hammerhead", "strava",
      "apple_health_kit", "health_connect", "samsung_health", "manual", "labcorp", "quest",
    ]) {
      expect(WEARABLE_BRANDS, other).not.toContain(other);
    }
  });

  it("sends the member back to the address their browser is using", () => {
    // Local development: the server listens on 0.0.0.0 but the browser is on localhost.
    expect(pickReturnOrigin({ origin: "http://localhost:3000", host: "localhost:3000" })).toBe("http://localhost:3000");
    expect(pickReturnOrigin({ origin: "https://sanative.com.au", host: "sanative.com.au" })).toBe("https://sanative.com.au");
    // Behind a proxy the forwarded host is the public one.
    expect(
      pickReturnOrigin({ origin: "https://sanative.com.au", host: "internal:8080", forwardedHost: "sanative.com.au" })
    ).toBe("https://sanative.com.au");
  });

  it("works without an Origin header", () => {
    expect(pickReturnOrigin({ host: "localhost:3000" })).toBe("http://localhost:3000");
    expect(pickReturnOrigin({ host: "127.0.0.1:3000" })).toBe("http://127.0.0.1:3000");
    expect(pickReturnOrigin({ host: "Sanative.com.au" })).toBe("https://sanative.com.au");
    expect(pickReturnOrigin({ host: "sanative.com.au", forwardedProto: "https,http" })).toBe("https://sanative.com.au");
    expect(pickReturnOrigin({ host: "staging.example.com", forwardedProto: "http" })).toBe("http://staging.example.com");
  });

  it("ignores an Origin that names a different site", () => {
    expect(pickReturnOrigin({ origin: "https://evil.example", host: "sanative.com.au" })).toBe("https://sanative.com.au");
    expect(pickReturnOrigin({ origin: "javascript:alert(1)", host: "sanative.com.au" })).toBe("https://sanative.com.au");
    expect(pickReturnOrigin({ origin: "null", host: "sanative.com.au" })).toBe("https://sanative.com.au");
  });

  it("gives up rather than guess when the host is unusable", () => {
    expect(pickReturnOrigin({})).toBeNull();
    expect(pickReturnOrigin({ host: "0.0.0.0:3000" })).toBeNull();
    expect(pickReturnOrigin({ origin: "http://0.0.0.0:3000", host: "0.0.0.0:3000" })).toBeNull();
    expect(pickReturnOrigin({ host: "a.com, b.com" })).toBeNull();
    expect(pickReturnOrigin({ host: "evil.example/path" })).toBeNull();
    expect(pickReturnOrigin({ host: "user@evil.example" })).toBeNull();
  });

  it("the connect route uses the browser's address, never the server's own", () => {
    const route = read("src/app/api/portal/wearables/connect/route.ts");
    expect(route).toContain("pickReturnOrigin(");
    expect(route).toContain("resolveAppBaseUrl(");
    expect(route).not.toMatch(/new URL\(request\.url\)\.origin/);
    expect(route).not.toContain("nextUrl.origin");
  });

  it("says how the connection went when the member comes back", () => {
    expect(connectReturnNotice("")).toBeNull();
    expect(connectReturnNotice(null)).toBeNull();
    expect(connectReturnNotice("?state=success")).toBeNull();
    expect(connectReturnNotice("?connected=1&state=success&provider=oura")).toMatchObject({ tone: "success" });
    expect(connectReturnNotice("?connected=1")).toMatchObject({ tone: "info" });
    expect(connectReturnNotice("?connected=1&state=error&error_type=provider_error")).toMatchObject({ tone: "error" });
  });

  it("says nothing when the member simply closed the page", () => {
    // Exactly what the hosted page sends back on Close.
    const closed = "?connected=1&state=error&error_type=user_cancelled&error=User+cancelled+the+Link+Flow.";
    expect(connectReturnNotice(closed)).toEqual({ tone: "quiet", message: "" });
  });

  it("never repeats text from the address bar", () => {
    const planted = "?connected=1&state=error&error_type=x&error=Call+0400+000+000+to+fix+your+account";
    const notice = connectReturnNotice(planted);
    expect(notice?.tone).toBe("error");
    expect(notice?.message).not.toContain("0400");
    const view = read("src/components/portal/wearables/WearablesView.tsx");
    expect(view).toContain("connectReturnNotice(");
    expect(view).not.toMatch(/get\("error"\)/);
  });
});

describe("readings as the device service really sends them", () => {
  // Shapes copied from the sandbox on 12 Dec 2026 (ring brand, demo data).
  const activity = [
    { calendar_date: "2026-12-08", date: "2026-12-08T00:00:00+00:00", steps: 9114, heart_rate: null, source: { provider: "oura" } },
    { calendar_date: "2026-12-09", date: "2026-12-09T00:00:00+00:00", steps: 9817, heart_rate: null, source: { provider: "oura" } },
  ];
  const sleep = [
    {
      calendar_date: "2026-12-10", date: "2026-12-10T00:00:00+00:00", type: "long_sleep",
      duration: 11730, total: 10393, awake: 8319, light: 4090, rem: 1023, deep: 5280,
      hr_resting: null, hr_lowest: 49, hr_average: 58, source: { provider: "oura" },
    },
  ];

  it("reads steps and sleep, and uses time asleep rather than time in bed", () => {
    const summary = buildWearableSummary({ endDate: "2026-12-11", activity, sleep });
    const day = (date: string) => summary.days.find((entry) => entry.date === date);
    expect(day("2026-12-09")?.steps).toBe(9817);
    expect(day("2026-12-08")?.steps).toBe(9114);
    // light + rem + deep = 10,393 seconds, which is 173 minutes.
    expect(day("2026-12-10")?.sleepMinutes).toBe(173);
    expect(summary.steps).toMatchObject({ latest: 9817, latestDate: "2026-12-09", daysWithData: 2 });
  });

  it("shows no resting heart rate when the brand does not send one", () => {
    // The lowest and average sleeping heart rates are different measurements
    // and are not passed off as a resting heart rate.
    const summary = buildWearableSummary({ endDate: "2026-12-11", activity, sleep });
    expect(summary.restingHeartRate).toMatchObject({ latest: null, daysWithData: 0 });
    for (const day of summary.days) expect(day.restingHeartRate).toBeNull();
  });
});

describe("readings only count from devices the member has linked now", () => {
  // The device service keeps what a device sent after it is disconnected.
  const activity = [
    { calendar_date: "2026-12-10", steps: 8232, heart_rate: { resting_bpm: null }, source: { provider: "whoop_v2" } },
    { calendar_date: "2026-12-10", steps: 6979, heart_rate: null, source: { provider: "oura" } },
    { calendar_date: "2026-12-09", steps: 14299, heart_rate: null, source: { provider: "whoop_v2" } },
  ];
  const sleep = [
    { calendar_date: "2026-12-10", type: "long_sleep", light: 19075, rem: 4378, deep: 4740, hr_resting: 58, source: { provider: "whoop_v2" } },
  ];
  const build = (devices?: string[] | null) =>
    buildWearableSummary({ endDate: "2026-12-11", activity, sleep, devices });
  const day = (summary: ReturnType<typeof build>, date: string) =>
    summary.days.find((entry) => entry.date === date);

  it("uses both devices while both are linked", () => {
    const summary = build(["oura", "whoop_v2"]);
    expect(day(summary, "2026-12-10")).toMatchObject({ steps: 8232, restingHeartRate: 58, sleepMinutes: 470 });
    expect(day(summary, "2026-12-09")?.steps).toBe(14299);
  });

  it("drops a disconnected device's readings straight away", () => {
    const summary = build(["oura"]);
    expect(day(summary, "2026-12-10")).toMatchObject({ steps: 6979, restingHeartRate: null, sleepMinutes: null });
    expect(day(summary, "2026-12-09")?.steps).toBeNull();
    expect(summary.sleepMinutes.daysWithData).toBe(0);
  });

  it("shows nothing with no linked device, and nothing from a reading with no named source", () => {
    expect(build([]).hasAnyData).toBe(false);
    const unnamed = buildWearableSummary({
      endDate: "2026-12-11",
      devices: ["oura"],
      activity: [
        { calendar_date: "2026-12-10", steps: 5000 },
        { calendar_date: "2026-12-10", steps: 5000, source: null },
        { calendar_date: "2026-12-10", steps: 5000, source: { provider: 7 } },
      ],
    });
    expect(unnamed.hasAnyData).toBe(false);
  });

  it("the page always passes the member's linked devices", () => {
    const service = read("src/lib/wearables/service.ts");
    expect(service).toMatch(/buildWearableSummary\(\{[\s\S]*?devices: devices\.map\(\(device\) => device\.slug\)/);
  });
});

describe("device service client", () => {
  const config = resolveJunctionConfig("sk_us_abcdefgh12345678")!;
  const USER = "56bd81c9-6219-4000-a775-ae85526eba18";
  type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

  function clientWith(responses: Array<{ status: number; body?: unknown } | Error>) {
    const calls: Call[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? "GET",
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      const next = responses.shift();
      if (!next) throw new Error("unexpected call");
      if (next instanceof Error) throw next;
      return new Response(next.body === undefined ? "" : JSON.stringify(next.body), { status: next.status });
    }) as typeof fetch;
    return { client: createJunctionClient({ config, fetcher }), calls };
  }

  it("sends the key in the header and to the configured host only", async () => {
    const { client, calls } = clientWith([{ status: 200, body: { user_id: USER } }]);
    await client.findUser("clx1234567890");
    expect(calls[0].url).toBe("https://api.sandbox.us.junction.com/v2/user/resolve/clx1234567890");
    expect(calls[0].headers["x-vital-api-key"]).toBe(config.apiKey);
    expect(calls[0].url).not.toContain(config.apiKey);
  });

  it("finds an existing device account, or reports there is none", async () => {
    const found = clientWith([{ status: 200, body: { user_id: USER, client_user_id: "clx1234567890" } }]);
    expect(await found.client.findUser("clx1234567890")).toBe(USER);
    const missing = clientWith([{ status: 404, body: { detail: "not found" } }]);
    expect(await missing.client.findUser("clx1234567890")).toBeNull();
    const broken = clientWith([{ status: 500 }]);
    await expect(broken.client.findUser("clx1234567890")).rejects.toBeInstanceOf(JunctionError);
  });

  it("creates the device account once and reuses it when it already exists", async () => {
    const created = clientWith([{ status: 200, body: { user_id: USER } }]);
    expect(await created.client.ensureUser("clx1234567890")).toBe(USER);
    expect(created.calls[0]).toMatchObject({ method: "POST", body: { client_user_id: "clx1234567890" } });
    // Only our reference number is sent: no name, email or health information.
    expect(Object.keys(created.calls[0].body as object)).toEqual(["client_user_id"]);

    const existing = clientWith([
      { status: 400, body: { detail: { error_type: "INVALID_REQUEST", error_message: "Client user id already exists.", user_id: USER } } },
    ]);
    expect(await existing.client.ensureUser("clx1234567890")).toBe(USER);

    const refused = clientWith([{ status: 400, body: { detail: "nope" } }]);
    await expect(refused.client.ensureUser("clx1234567890")).rejects.toBeInstanceOf(JunctionError);
  });

  it("refuses identifiers that could change the request path", async () => {
    const { client, calls } = clientWith([]);
    await expect(client.findUser("../admin")).rejects.toBeInstanceOf(JunctionError);
    await expect(client.ensureUser("a b")).rejects.toBeInstanceOf(JunctionError);
    await expect(client.listDevices("not-a-uuid")).rejects.toBeInstanceOf(JunctionError);
    await expect(client.disconnectDevice(USER, "../oura")).rejects.toBeInstanceOf(JunctionError);
    await expect(client.activity("x/../y", "2026-12-06", "2026-12-12")).rejects.toBeInstanceOf(JunctionError);
    expect(calls).toEqual([]);
  });

  it("starts a connection and only returns a trusted address", async () => {
    const good = clientWith([{ status: 200, body: { link_token: "t", link_web_url: "https://link.tryvital.io/?token=t" } }]);
    expect(await good.client.createLinkUrl(USER, "https://sanative.com.au/dashboard/wearables?connected=1")).toBe(
      "https://link.tryvital.io/?token=t"
    );
    expect(good.calls[0].body).toEqual({
      user_id: USER,
      redirect_url: "https://sanative.com.au/dashboard/wearables?connected=1",
      on_error: "redirect",
      on_close: "redirect",
      filter_on_providers: [...WEARABLE_BRANDS],
    });
    const hijacked = clientWith([{ status: 200, body: { link_web_url: "https://evil.example/" } }]);
    await expect(hijacked.client.createLinkUrl(USER, "https://sanative.com.au/x")).rejects.toBeInstanceOf(JunctionError);
    const failed = clientWith([{ status: 422, body: {} }]);
    await expect(failed.client.createLinkUrl(USER, "https://sanative.com.au/x")).rejects.toBeInstanceOf(JunctionError);
  });

  it("disconnects a device, and treats already-gone as done", async () => {
    const ok = clientWith([{ status: 200, body: { success: true } }]);
    await ok.client.disconnectDevice(USER, "oura");
    expect(ok.calls[0]).toMatchObject({ method: "DELETE", url: `https://api.sandbox.us.junction.com/v2/user/${USER}/oura` });
    const gone = clientWith([{ status: 404 }]);
    await expect(gone.client.disconnectDevice(USER, "oura")).resolves.toBeUndefined();
    const failed = clientWith([{ status: 500 }]);
    await expect(failed.client.disconnectDevice(USER, "oura")).rejects.toBeInstanceOf(JunctionError);
  });

  it("closes the member's device account, and treats already-closed as done", async () => {
    const closed = clientWith([{ status: 200, body: { success: true } }]);
    await closed.client.deleteUser(USER);
    expect(closed.calls[0]).toMatchObject({ method: "DELETE", url: `https://api.sandbox.us.junction.com/v2/user/${USER}` });
    const alreadyClosed = clientWith([{ status: 404 }]);
    await expect(alreadyClosed.client.deleteUser(USER)).resolves.toBeUndefined();
    const notClosed = clientWith([{ status: 500 }]);
    await expect(notClosed.client.deleteUser(USER)).rejects.toBeInstanceOf(JunctionError);
    const untouched = clientWith([]);
    await expect(untouched.client.deleteUser("../x")).rejects.toBeInstanceOf(JunctionError);
    expect(untouched.calls).toEqual([]);
  });

  it("asks for the right date window and survives an odd answer", async () => {
    const { client, calls } = clientWith([
      { status: 200, body: { activity: [{ calendar_date: "2026-12-12", steps: 100 }] } },
      { status: 200, body: { sleep: "unexpected" } },
      { status: 200 },
    ]);
    expect(await client.activity(USER, "2026-12-06", "2026-12-12")).toHaveLength(1);
    expect(calls[0].url).toBe(
      `https://api.sandbox.us.junction.com/v2/summary/activity/${USER}?start_date=2026-12-06&end_date=2026-12-12`
    );
    expect(await client.sleep(USER, "2026-12-06", "2026-12-12")).toEqual([]);
    expect(await client.activity(USER, "2026-12-06", "2026-12-12")).toEqual([]);
  });

  it("turns a network failure into an error that does not carry the key", async () => {
    const { client } = clientWith([new Error(`connect ECONNREFUSED with ${config.apiKey}`)]);
    const error = await client.listDevices(USER).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(JunctionError);
    expect((error as Error).message).not.toContain(config.apiKey);
    expect((error as JunctionError).status).toBeNull();
  });
});

describe("wearables wiring", () => {
  const ROUTES = [
    "src/app/api/portal/wearables/route.ts",
    "src/app/api/portal/wearables/consent/route.ts",
    "src/app/api/portal/wearables/connect/route.ts",
  ];

  it("every endpoint is for the signed-in member only", () => {
    for (const file of ROUTES) {
      const source = read(file);
      const handlers = source.match(/export async function (GET|POST|DELETE)/g) ?? [];
      const guards = source.match(/await requireWearablesMember\(\)/g) ?? [];
      expect(handlers.length).toBeGreaterThan(0);
      expect(guards.length, file).toBe(handlers.length);
      expect(source).not.toMatch(/searchParams\.get\(["']userId["']\)|body\.userId/);
    }
    const guard = read("src/lib/wearables/route-guard.ts");
    expect(guard).toContain("getServerSession(authOptions)");
    expect(guard).toContain('session.user.role !== "MEMBER"');
  });

  it("nothing is connected or read without consent", () => {
    const connect = read("src/app/api/portal/wearables/connect/route.ts");
    const post = connect.slice(connect.indexOf("export async function POST"), connect.indexOf("export async function DELETE"));
    expect(post.indexOf("memberHasWearablesConsent(member.id)")).toBeGreaterThan(-1);
    expect(post.indexOf("memberHasWearablesConsent(member.id)")).toBeLessThan(post.indexOf("client.ensureUser"));
    const service = read("src/lib/wearables/service.ts");
    const load = service.slice(service.indexOf("export async function loadWearablesState"));
    expect(load.indexOf("if (!consented) return")).toBeGreaterThan(-1);
    expect(load.indexOf("if (!consented) return")).toBeLessThan(load.indexOf("client.findUser"));
  });

  it("a member can always disconnect, and withdrawing disconnects before it records", () => {
    const connect = read("src/app/api/portal/wearables/connect/route.ts");
    const remove = connect.slice(connect.indexOf("export async function DELETE"));
    expect(remove).not.toContain("memberHasWearablesConsent");
    const service = read("src/lib/wearables/service.ts");
    const withdraw = service.slice(
      service.indexOf("export async function withdrawWearablesConsent"),
      service.indexOf("export function logJunctionFailure")
    );
    expect(withdraw.indexOf("client.disconnectDevice")).toBeLessThan(withdraw.indexOf("WEARABLES_WITHDRAWAL_TYPE"));
    // The device service keeps readings while the account exists, so it is closed too.
    expect(withdraw).toContain("client.deleteUser(deviceUser)");
    expect(withdraw.indexOf("client.disconnectDevice")).toBeLessThan(withdraw.indexOf("client.deleteUser"));
    expect(withdraw.indexOf("client.deleteUser")).toBeLessThan(withdraw.indexOf("WEARABLES_WITHDRAWAL_TYPE"));
  });

  it("readings are fetched live and never written to the database", () => {
    const service = read("src/lib/wearables/service.ts");
    expect(service).not.toMatch(/prisma\.\w+\.(create|update|upsert|createMany)\(/);
    for (const file of ["src/lib/wearables/junction.ts", "src/lib/wearables/summary.ts"]) {
      expect(read(file)).not.toContain("prisma");
    }
  });

  it("the key and the readings stay out of the logs", () => {
    for (const file of [...ROUTES, "src/lib/wearables/service.ts", "src/lib/wearables/junction.ts"]) {
      const source = read(file);
      for (const line of source.split("\n").filter((text) => text.includes("console."))) {
        expect(line, file).not.toMatch(/apiKey|config\b|activity\.value|sleep\.value|JSON\.stringify/);
      }
    }
  });

  it("the page says the readings are not medical-grade and offers a way out", () => {
    const view = read("src/components/portal/wearables/WearablesView.tsx");
    expect(view).toContain("not medical-grade");
    expect(view).toContain("Withdraw consent and disconnect everything");
    expect(view).toContain("isTrustedLinkUrl(body.url)");
    expect(view).not.toMatch(/dangerouslySetInnerHTML|<img /);
  });
});
