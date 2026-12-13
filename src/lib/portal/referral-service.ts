import { randomBytes } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildReferralSummary,
  decideInviteClaim,
  INVITE_JOIN_NOTE,
  INVITE_LINK_NOTE,
  inviteCodeFromBytes,
  joinCodeFor,
  joinNoteFor,
  normaliseInviteCode,
  type ClaimRefusal,
  type ReferralSummary,
} from "./referral";

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

function newInviteCode(): string {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = inviteCodeFromBytes(randomBytes(32));
    if (code) return code;
  }
  throw new Error("Could not generate an invite code");
}

async function findInviteLink(userId: string) {
  return prisma.referral.findFirst({
    where: { referrerId: userId, refereeId: null, notes: INVITE_LINK_NOTE },
    orderBy: { createdAt: "asc" },
    select: { code: true, status: true },
  });
}

/** The member's personal code, creating it the first time it is asked for. */
export async function ensureInviteCode(userId: string): Promise<string> {
  const existing = await findInviteLink(userId);
  if (existing) return existing.code;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const created = await prisma.referral.create({
        data: {
          referrerId: userId,
          code: newInviteCode(),
          status: "PENDING",
          notes: INVITE_LINK_NOTE,
        },
        select: { code: true },
      });
      // Two tabs opening the page together can both get here. Keep the oldest.
      const oldest = await findInviteLink(userId);
      return oldest?.code ?? created.code;
    } catch (error) {
      // The code is already taken by someone else: draw another.
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new Error("Could not create an invite code");
}

/** Counts for the member's page. Null until they have a link. */
export async function loadReferralSummary(userId: string): Promise<ReferralSummary | null> {
  const link = await findInviteLink(userId);
  if (!link) return null;
  const joins = await prisma.referral.findMany({
    where: { referrerId: userId, refereeId: { not: null }, notes: { startsWith: INVITE_JOIN_NOTE } },
    select: { referredAt: true },
    orderBy: { referredAt: "desc" },
    take: 500,
  });
  return buildReferralSummary(link.code, joins);
}

export type ClaimOutcome = { claimed: true } | { claimed: false; reason: ClaimRefusal };

/**
 * Record that the signed-in member joined through a friend's link.
 * Safe to call more than once: a friend can only ever be recorded once.
 */
export async function claimInvite(refereeId: string, rawCode: unknown): Promise<ClaimOutcome> {
  const code = normaliseInviteCode(typeof rawCode === "string" ? rawCode : null);
  if (!code) return { claimed: false, reason: "invalid_code" };

  const [referee, link, existingJoin] = await Promise.all([
    prisma.user.findUnique({
      where: { id: refereeId },
      select: { id: true, role: true, createdAt: true },
    }),
    prisma.referral.findUnique({
      where: { code },
      select: { referrerId: true, status: true, notes: true, refereeId: true },
    }),
    prisma.referral.findUnique({ where: { code: joinCodeFor(refereeId) }, select: { id: true } }),
  ]);
  if (!referee) return { claimed: false, reason: "not_a_member" };

  const decision = decideInviteClaim({
    code,
    referee,
    link,
    alreadyReferred: Boolean(existingJoin),
    now: new Date(),
  });
  if (!decision.ok) return { claimed: false, reason: decision.reason };

  // The person who shared the link must still have an account.
  const referrer = await prisma.user.findUnique({
    where: { id: decision.referrerId },
    select: { id: true },
  });
  if (!referrer) return { claimed: false, reason: "unknown_link" };

  try {
    await prisma.referral.create({
      data: {
        referrerId: decision.referrerId,
        refereeId,
        code: joinCodeFor(refereeId),
        status: "PENDING",
        notes: joinNoteFor(code),
      },
    });
    return { claimed: true };
  } catch (error) {
    // Another request recorded this friend a moment ago.
    if (isUniqueViolation(error)) return { claimed: false, reason: "already_referred" };
    throw error;
  }
}
