import { prisma } from "@/lib/prisma";
import {
  LEAD_KEY_LABEL,
  cleanOverrideNote,
  isLeadKey,
  type LeadKey,
  type MemberLeadOverride,
  type StaffNextStepOverride,
} from "@/lib/portal/next-step-override";

/**
 * Stores a doctor's override of a member's next step.
 * Rows are history: replacing or clearing sets clearedAt. Nothing is deleted.
 */

export class NextStepOverrideError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "NextStepOverrideError";
    this.status = status;
  }
}

export type OverrideActor = { id: string; role: string };

const HISTORY_LIMIT = 10;

async function requireMember(userId: string): Promise<void> {
  const member = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!member || member.role !== "MEMBER") throw new NextStepOverrideError("Member not found", 404);
}

/** The override in force for a member, for the member's own Home. Read-only. */
export async function loadMemberLeadOverride(userId: string): Promise<MemberLeadOverride | null> {
  const row = await prisma.nextStepOverride.findFirst({
    where: { userId, clearedAt: null },
    orderBy: { createdAt: "desc" },
    select: { leadKey: true, createdAt: true },
  });
  if (!row || !isLeadKey(row.leadKey)) return null;
  return { leadKey: row.leadKey, setAt: row.createdAt.toISOString() };
}

function staffName(user: { firstName: string; lastName: string; role: string } | undefined): string {
  if (!user) return "Staff";
  const name = `${user.firstName} ${user.lastName}`.trim();
  if (!name) return "Staff";
  return user.role === "DOCTOR" && !/^dr\b/i.test(name) ? `Dr ${name}` : name;
}

/** The override in force and the recent history, for staff. Read-only. */
export async function loadStaffNextStepOverride(
  userId: string
): Promise<{ current: StaffNextStepOverride | null; history: StaffNextStepOverride[] }> {
  await requireMember(userId);
  const rows = await prisma.nextStepOverride.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: HISTORY_LIMIT,
  });
  const staffIds = [...new Set(rows.map((row) => row.setByUserId))];
  const staff = staffIds.length
    ? await prisma.user.findMany({
        where: { id: { in: staffIds } },
        select: { id: true, firstName: true, lastName: true, role: true },
      })
    : [];
  const byId = new Map(staff.map((user) => [user.id, user]));

  const views: StaffNextStepOverride[] = [];
  for (const row of rows) {
    if (!isLeadKey(row.leadKey)) continue;
    views.push({
      id: row.id,
      leadKey: row.leadKey,
      label: LEAD_KEY_LABEL[row.leadKey],
      note: row.note,
      setByName: staffName(byId.get(row.setByUserId)),
      setByRole: row.setByRole,
      setAt: row.createdAt.toISOString(),
      clearedAt: row.clearedAt ? row.clearedAt.toISOString() : null,
    });
  }
  return { current: views.find((view) => !view.clearedAt) ?? null, history: views };
}

/** Set the override. Any override already in force is closed first, in the same transaction. */
export async function setNextStepOverride(input: {
  userId: string;
  leadKey: LeadKey;
  note?: unknown;
  actor: OverrideActor;
}): Promise<void> {
  await requireMember(input.userId);
  const now = new Date();
  await prisma.$transaction([
    prisma.nextStepOverride.updateMany({
      where: { userId: input.userId, clearedAt: null },
      data: { clearedAt: now, clearedByUserId: input.actor.id },
    }),
    prisma.nextStepOverride.create({
      data: {
        userId: input.userId,
        leadKey: input.leadKey,
        note: cleanOverrideNote(input.note),
        setByUserId: input.actor.id,
        setByRole: input.actor.role,
      },
    }),
  ]);
}

/** Return the member to the usual order. Returns false when no override was in force. */
export async function clearNextStepOverride(input: { userId: string; actor: OverrideActor }): Promise<boolean> {
  await requireMember(input.userId);
  const result = await prisma.nextStepOverride.updateMany({
    where: { userId: input.userId, clearedAt: null },
    data: { clearedAt: new Date(), clearedByUserId: input.actor.id },
  });
  return result.count > 0;
}
