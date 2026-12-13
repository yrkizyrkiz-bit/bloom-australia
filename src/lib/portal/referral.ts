/**
 * Refer a friend: the rules, with no database or browser in sight.
 *
 * A member has one personal link. A friend who opens it carries the code in a
 * first-party cookie until they have an account, and the join is then recorded
 * once. Nothing about either person's health is involved at any point.
 */
import { monthYearLabel } from "./date-labels";

export const INVITE_PARAM = "invite";
export const INVITE_COOKIE = "sanative_invite";
/** How long a friend has between opening the link and creating an account. */
export const INVITE_COOKIE_DAYS = 30;
/** A referral only counts for an account created this recently. */
export const INVITE_CLAIM_WINDOW_DAYS = 30;

/** Marks a Referral row as a member's personal link. */
export const INVITE_LINK_NOTE = "MEMBER_INVITE_LINK";
/** Marks a Referral row as a friend who joined through a link. */
export const INVITE_JOIN_NOTE = "MEMBER_INVITE_JOIN";

export const INVITE_CODE_LENGTH = 8;
/** No 0, O, 1, I or L, so a code read aloud or typed by hand still works. */
export const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const CODE_PATTERN = new RegExp(`^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`);

/** A code as stored, or null when the input could not be one. */
export function normaliseInviteCode(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/**
 * A fresh code from random bytes. Bytes that would skew the alphabet are
 * skipped, so every character is equally likely.
 */
export function inviteCodeFromBytes(bytes: Uint8Array): string | null {
  const size = INVITE_CODE_ALPHABET.length;
  const limit = 256 - (256 % size);
  let code = "";
  for (const byte of bytes) {
    if (byte >= limit) continue;
    code += INVITE_CODE_ALPHABET[byte % size];
    if (code.length === INVITE_CODE_LENGTH) return code;
  }
  return null;
}

/** The join row's code. One per friend, so a friend can only ever join once. */
export function joinCodeFor(refereeId: string): string {
  return `JOIN-${refereeId}`;
}

export function joinNoteFor(linkCode: string): string {
  return `${INVITE_JOIN_NOTE} via=${linkCode}`;
}

export function buildInviteLink(origin: string, code: string): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}/?${INVITE_PARAM}=${encodeURIComponent(code)}`;
}

/** The invite code in an address's query string, if it carries a valid one. */
export function inviteCodeFromSearch(search: string | null | undefined): string | null {
  if (!search) return null;
  try {
    return normaliseInviteCode(new URLSearchParams(search.replace(/^\?/, "")).get(INVITE_PARAM));
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Cookie                                                              */
/* ------------------------------------------------------------------ */

export function inviteCookieString(code: string, secure: boolean): string {
  const maxAge = INVITE_COOKIE_DAYS * 24 * 60 * 60;
  return [
    `${INVITE_COOKIE}=${encodeURIComponent(code)}`,
    "Path=/",
    `Max-Age=${maxAge}`,
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

export function clearInviteCookieString(secure: boolean): string {
  return [
    `${INVITE_COOKIE}=`,
    "Path=/",
    "Max-Age=0",
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

export function readInviteCookie(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() !== INVITE_COOKIE) continue;
    try {
      return normaliseInviteCode(decodeURIComponent(part.slice(index + 1).trim()));
    } catch {
      return null;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Who may refer, and who counts as referred                           */
/* ------------------------------------------------------------------ */

/** Only members refer and are referred. Staff and GP sign-ins are left out. */
export function canUseReferrals(role: string | null | undefined): boolean {
  return role === "MEMBER";
}

export type ClaimRefusal =
  | "invalid_code"
  | "not_a_member"
  | "unknown_link"
  | "own_link"
  | "account_too_old"
  | "already_referred";

export type ClaimDecision = { ok: true; referrerId: string } | { ok: false; reason: ClaimRefusal };

export interface ClaimInput {
  code: string | null | undefined;
  referee: { id: string; role: string | null | undefined; createdAt: Date | string };
  /** The Referral row the code points at, if there is one. */
  link: { referrerId: string; status: string; notes: string | null; refereeId: string | null } | null;
  /** The friend already has a join row. */
  alreadyReferred: boolean;
  now: Date;
}

/** Whether a friend's account counts as joined through a member's link. */
export function decideInviteClaim(input: ClaimInput): ClaimDecision {
  if (!normaliseInviteCode(input.code)) return { ok: false, reason: "invalid_code" };
  if (!canUseReferrals(input.referee.role)) return { ok: false, reason: "not_a_member" };

  const link = input.link;
  if (!link || link.notes !== INVITE_LINK_NOTE || link.refereeId !== null || link.status !== "PENDING") {
    return { ok: false, reason: "unknown_link" };
  }
  if (link.referrerId === input.referee.id) return { ok: false, reason: "own_link" };

  const created = new Date(input.referee.createdAt).getTime();
  const age = input.now.getTime() - created;
  if (!Number.isFinite(created) || age > INVITE_CLAIM_WINDOW_DAYS * 86_400_000) {
    return { ok: false, reason: "account_too_old" };
  }
  if (input.alreadyReferred) return { ok: false, reason: "already_referred" };

  return { ok: true, referrerId: link.referrerId };
}

/* ------------------------------------------------------------------ */
/* What the member sees                                                */
/* ------------------------------------------------------------------ */

export interface ReferralSummary {
  code: string;
  joinedCount: number;
  /** Months in which friends joined, newest first. Never who they are. */
  joined: Array<{ monthKey: string; monthLabel: string; count: number }>;
}

export function buildReferralSummary(
  code: string,
  joins: ReadonlyArray<{ referredAt: Date | string }>
): ReferralSummary {
  const months = new Map<string, number>();
  for (const join of joins) {
    const date = new Date(join.referredAt);
    if (Number.isNaN(date.getTime())) continue;
    const key = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Australia/Sydney",
      year: "numeric",
      month: "2-digit",
    })
      .format(date)
      .slice(0, 7);
    months.set(key, (months.get(key) ?? 0) + 1);
  }

  const joined = [...months.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([monthKey, count]) => {
      const [year, month] = monthKey.split("-").map(Number);
      return {
        monthKey,
        count,
        monthLabel: monthYearLabel(year, month),
      };
    });

  return { code, joinedCount: joined.reduce((total, month) => total + month.count, 0), joined };
}

/* ------------------------------------------------------------------ */
/* Sharing                                                             */
/* ------------------------------------------------------------------ */

export const SHARE_TITLE = "Sanative";

export function shareMessage(link: string): string {
  return `I have been using Sanative to keep on top of my health. Here is my link if you would like to take a look: ${link}`;
}

export function shareEmailHref(link: string): string {
  const subject = encodeURIComponent("Have a look at Sanative");
  const body = encodeURIComponent(shareMessage(link));
  return `mailto:?subject=${subject}&body=${body}`;
}
