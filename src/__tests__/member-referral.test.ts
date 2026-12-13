import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildInviteLink,
  buildReferralSummary,
  canUseReferrals,
  clearInviteCookieString,
  decideInviteClaim,
  INVITE_CLAIM_WINDOW_DAYS,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  INVITE_COOKIE,
  INVITE_LINK_NOTE,
  INVITE_PARAM,
  inviteCodeFromBytes,
  inviteCodeFromSearch,
  inviteCookieString,
  joinCodeFor,
  joinNoteFor,
  normaliseInviteCode,
  readInviteCookie,
  shareEmailHref,
  shareMessage,
  type ClaimInput,
} from "@/lib/portal/referral";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const NOW = new Date("2026-12-12T01:00:00.000Z");
const CODE = "ABCD2345";

describe("invite codes", () => {
  it("are eight characters from an alphabet with no look-alikes", () => {
    expect(INVITE_CODE_LENGTH).toBe(8);
    for (const confusing of ["0", "O", "1", "I", "L"]) {
      expect(INVITE_CODE_ALPHABET).not.toContain(confusing);
    }
    expect(new Set(INVITE_CODE_ALPHABET).size).toBe(INVITE_CODE_ALPHABET.length);
  });

  it("are built from random bytes without favouring any character", () => {
    const bytes = Uint8Array.from({ length: 64 }, (_, index) => (index * 37 + 11) % 256);
    const code = inviteCodeFromBytes(bytes)!;
    expect(normaliseInviteCode(code)).toBe(code);
    // Bytes past the last whole multiple of the alphabet are skipped, not wrapped.
    const limit = 256 - (256 % INVITE_CODE_ALPHABET.length);
    expect(inviteCodeFromBytes(new Uint8Array(64).fill(limit))).toBeNull();
    expect(inviteCodeFromBytes(new Uint8Array(64).fill(255))).toBeNull();
    expect(inviteCodeFromBytes(new Uint8Array(3))).toBeNull();
    expect(inviteCodeFromBytes(new Uint8Array(8))).toBe("AAAAAAAA");
  });

  it("are accepted in any case and refused when malformed", () => {
    expect(normaliseInviteCode(" abcd2345 ")).toBe(CODE);
    for (const bad of [null, undefined, "", "ABCD234", "ABCD23456", "ABCD234O", "ABCD-345", "<script>", "JOIN-abc"]) {
      expect(normaliseInviteCode(bad)).toBeNull();
    }
  });

  it("a join row's code is tied to the friend, so they can only be recorded once", () => {
    expect(joinCodeFor("clx123")).toBe("JOIN-clx123");
    // It can never be mistaken for, or typed in as, a personal link.
    expect(normaliseInviteCode(joinCodeFor("clx123"))).toBeNull();
    expect(joinNoteFor(CODE)).toBe(`MEMBER_INVITE_JOIN via=${CODE}`);
  });
});

describe("the personal link", () => {
  it("is the home page with the code attached", () => {
    expect(buildInviteLink("https://sanative.com.au", CODE)).toBe(`https://sanative.com.au/?invite=${CODE}`);
    expect(buildInviteLink("https://sanative.com.au/", CODE)).toBe(`https://sanative.com.au/?invite=${CODE}`);
  });

  it("uses its own parameter, not the one GP referrals use", () => {
    expect(INVITE_PARAM).toBe("invite");
    expect(INVITE_PARAM).not.toBe("ref");
  });

  it("is read back from an address only when it carries a valid code", () => {
    expect(inviteCodeFromSearch(`?invite=${CODE}`)).toBe(CODE);
    expect(inviteCodeFromSearch(`utm_source=x&invite=${CODE.toLowerCase()}`)).toBe(CODE);
    expect(inviteCodeFromSearch("?invite=nope")).toBeNull();
    expect(inviteCodeFromSearch(`?ref=${CODE}`)).toBeNull();
    expect(inviteCodeFromSearch("")).toBeNull();
    expect(inviteCodeFromSearch(null)).toBeNull();
  });

  it("share text carries the link and makes no health or reward promise", () => {
    const link = buildInviteLink("https://sanative.com.au", CODE);
    const message = shareMessage(link);
    expect(message).toContain(link);
    expect(message).not.toMatch(/free|discount|reward|\$|cure|guarantee/i);
    const href = shareEmailHref(link);
    expect(href.startsWith("mailto:?subject=")).toBe(true);
    expect(decodeURIComponent(href)).toContain(link);
  });
});

describe("the invite cookie", () => {
  it("lasts 30 days, is first-party and is sent on ordinary navigation only", () => {
    const cookie = inviteCookieString(CODE, true);
    expect(cookie).toBe(`${INVITE_COOKIE}=${CODE}; Path=/; Max-Age=2592000; SameSite=Lax; Secure`);
    expect(inviteCookieString(CODE, false)).not.toContain("Secure");
    expect(cookie).not.toContain("Domain=");
  });

  it("is read back only when it holds a valid code", () => {
    expect(readInviteCookie(`a=1; ${INVITE_COOKIE}=${CODE}; b=2`)).toBe(CODE);
    expect(readInviteCookie(`${INVITE_COOKIE}=bad`)).toBeNull();
    expect(readInviteCookie(`${INVITE_COOKIE}=%E0%A4%A`)).toBeNull();
    expect(readInviteCookie(`not_${INVITE_COOKIE}=${CODE}`)).toBeNull();
    expect(readInviteCookie("")).toBeNull();
    expect(readInviteCookie(null)).toBeNull();
  });

  it("can be cleared", () => {
    expect(clearInviteCookieString(true)).toBe(`${INVITE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; Secure`);
  });
});

describe("who counts as referred", () => {
  const input = (over: Partial<ClaimInput> = {}): ClaimInput => ({
    code: CODE,
    referee: { id: "friend", role: "MEMBER", createdAt: "2026-12-10T00:00:00.000Z" },
    link: { referrerId: "member", status: "PENDING", notes: INVITE_LINK_NOTE, refereeId: null },
    alreadyReferred: false,
    now: NOW,
    ...over,
  });

  it("a new member who opened a friend's link", () => {
    expect(decideInviteClaim(input())).toEqual({ ok: true, referrerId: "member" });
  });

  it("not someone using their own link", () => {
    expect(decideInviteClaim(input({ referee: { id: "member", role: "MEMBER", createdAt: NOW } }))).toEqual({
      ok: false,
      reason: "own_link",
    });
  });

  it("not an account that already existed", () => {
    const old = new Date(NOW.getTime() - (INVITE_CLAIM_WINDOW_DAYS + 1) * 86_400_000);
    expect(decideInviteClaim(input({ referee: { id: "friend", role: "MEMBER", createdAt: old } }))).toEqual({
      ok: false,
      reason: "account_too_old",
    });
    const edge = new Date(NOW.getTime() - INVITE_CLAIM_WINDOW_DAYS * 86_400_000);
    expect(decideInviteClaim(input({ referee: { id: "friend", role: "MEMBER", createdAt: edge } })).ok).toBe(true);
    expect(
      decideInviteClaim(input({ referee: { id: "friend", role: "MEMBER", createdAt: "not a date" } }))
    ).toEqual({ ok: false, reason: "account_too_old" });
  });

  it("not twice", () => {
    expect(decideInviteClaim(input({ alreadyReferred: true }))).toEqual({
      ok: false,
      reason: "already_referred",
    });
  });

  it("not staff or GP accounts", () => {
    for (const role of ["ADMIN", "SUPER_ADMIN", "DOCTOR", "CARE_PARTNER", "GP", null, undefined]) {
      expect(canUseReferrals(role)).toBe(false);
      expect(decideInviteClaim(input({ referee: { id: "friend", role, createdAt: NOW } }))).toEqual({
        ok: false,
        reason: "not_a_member",
      });
    }
    expect(canUseReferrals("MEMBER")).toBe(true);
  });

  it("not through a code that is not a live personal link", () => {
    const cases: Array<ClaimInput["link"]> = [
      null,
      { referrerId: "member", status: "CANCELLED", notes: INVITE_LINK_NOTE, refereeId: null },
      { referrerId: "member", status: "PENDING", notes: null, refereeId: null },
      { referrerId: "member", status: "PENDING", notes: "GP referral", refereeId: null },
      // A join row is not a link, even though it sits in the same table.
      { referrerId: "member", status: "PENDING", notes: joinNoteFor(CODE), refereeId: "someone" },
      { referrerId: "member", status: "PENDING", notes: INVITE_LINK_NOTE, refereeId: "someone" },
    ];
    for (const link of cases) {
      expect(decideInviteClaim(input({ link }))).toEqual({ ok: false, reason: "unknown_link" });
    }
  });

  it("not with a malformed code, whatever else is true", () => {
    for (const code of [null, "", "short", "JOIN-friend", "ABCD234O"]) {
      expect(decideInviteClaim(input({ code }))).toEqual({ ok: false, reason: "invalid_code" });
    }
  });
});

describe("what the member sees", () => {
  it("is a count by month, newest first, in Sydney time", () => {
    const summary = buildReferralSummary(CODE, [
      { referredAt: "2026-11-30T13:30:00.000Z" }, // 1 December in Sydney
      { referredAt: "2026-12-05T00:00:00.000Z" },
      { referredAt: "2026-10-02T00:00:00.000Z" },
      { referredAt: "not a date" },
    ]);
    expect(summary).toEqual({
      code: CODE,
      joinedCount: 3,
      joined: [
        { monthKey: "2026-12", monthLabel: "December 2026", count: 2 },
        { monthKey: "2026-10", monthLabel: "October 2026", count: 1 },
      ],
    });
  });

  it("is zero, not an error, before anyone has joined", () => {
    expect(buildReferralSummary(CODE, [])).toEqual({ code: CODE, joinedCount: 0, joined: [] });
  });

  it("never includes who the friends are", () => {
    const summary = buildReferralSummary(CODE, [{ referredAt: NOW }]);
    expect(JSON.stringify(summary)).not.toMatch(/refereeId|email|name/i);
    const service = read("src/lib/portal/referral-service.ts");
    const loader = service.slice(service.indexOf("export async function loadReferralSummary"), service.indexOf("export type ClaimOutcome"));
    expect(loader).toContain("select: { referredAt: true }");
    expect(loader).not.toContain("refereeId: true");
  });
});

describe("referral wiring", () => {
  it("both endpoints need a signed-in session and act only for that member", () => {
    for (const file of ["src/app/api/portal/referral/route.ts", "src/app/api/portal/referral/claim/route.ts"]) {
      const source = read(file);
      expect(source).toContain("getServerSession(authOptions)");
      expect(source).toContain('{ status: 401 }');
      expect(source).not.toMatch(/searchParams\.get\(["']userId["']\)/);
      expect(source).not.toMatch(/body\.userId|\.referrerId\s*=\s*body/);
    }
    expect(read("src/app/api/portal/referral/route.ts")).toContain("canUseReferrals(session.user.role)");
  });

  it("the claim endpoint does not tell the browser why a code was refused", () => {
    const source = read("src/app/api/portal/referral/claim/route.ts");
    expect(source).toContain("{ claimed: outcome.claimed }");
    expect(source).not.toContain("outcome.reason");
  });

  it("a friend is recorded under a unique code, so two requests cannot record them twice", () => {
    const service = read("src/lib/portal/referral-service.ts");
    expect(service).toContain("code: joinCodeFor(refereeId)");
    expect(service).toContain("isUniqueViolation(error)");
    // No reward is recorded or promised until the terms are decided.
    expect(service).not.toMatch(/rewardIssued|rewardAmount/);
    expect(read("src/components/portal/referral/ReferView.tsx")).not.toMatch(/reward|credit|discount|\$\d/i);
  });

  it("the code is captured on arrival and claimed once after sign-in", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain("<InviteCapture />");
    const capture = read("src/components/portal/referral/InviteCapture.tsx");
    expect(capture).toContain("inviteCodeFromSearch(window.location.search)");
    expect(capture).toContain("if (!code) return;");
    const dashboard = read("src/app/dashboard/DashboardLayoutClient.tsx");
    expect(dashboard).toContain("<ReferralClaim />");
    const claim = read("src/components/portal/referral/ReferralClaim.tsx");
    // The code is dropped only once the server has answered.
    expect(claim).toContain("if (response.ok) {");
    expect(claim).toContain("clearInviteCookieString(");
  });
});
