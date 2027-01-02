import { prisma } from "@/lib/prisma";
import {
  buildCheckups,
  isCheckupResultKind,
  moveTargets,
  parseMoveTarget,
  type CheckupOverride,
  type CheckupResult,
  type CheckupResultKind,
  type Checkups,
} from "@/lib/portal/checkups";
import { loadPlanLevel } from "@/lib/portal/plan-level-service";

/**
 * Gathers a member's results and files them into this plan year's check-ups.
 *
 * Reading is read-only: it must not call anything that writes. The only
 * writes here are a doctor's moves, kept as history.
 */

export class CheckupError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "CheckupError";
    this.status = status;
  }
}

function dayKey(date: Date | null | undefined): string | null {
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

async function activeOverrides(userId: string): Promise<CheckupOverride[]> {
  const rows = await prisma.checkupOverride.findMany({
    where: { userId, clearedAt: null },
    orderBy: { createdAt: "desc" },
    select: { resultKind: true, resultId: true, target: true },
  });
  const seen = new Set<string>();
  const overrides: CheckupOverride[] = [];
  for (const row of rows) {
    const target = parseMoveTarget(row.target);
    if (!isCheckupResultKind(row.resultKind) || target === null) continue;
    const key = `${row.resultKind}|${row.resultId}`;
    if (seen.has(key)) continue; // Newest first, so the first one seen is the one in force.
    seen.add(key);
    overrides.push({ kind: row.resultKind, resultId: row.resultId, target });
  }
  return overrides;
}

/** The member's check-ups for the current plan year. Read-only. */
export async function loadCheckups(userId: string, now: Date = new Date()): Promise<Checkups> {
  const plan = await loadPlanLevel(userId, now);
  const [bloodCycles, dexaScans, vo2Tests, valdReports, overrides] = await Promise.all([
    prisma.healthCheck.findMany({
      where: { userId, resultDateKey: { not: null } },
      select: { id: true, resultDateKey: true, action: true },
    }),
    prisma.dexaScan.findMany({ where: { userId, state: "published" }, select: { id: true, scanDate: true } }),
    prisma.vo2Test.findMany({ where: { userId, state: "published" }, select: { id: true, testedAt: true } }),
    prisma.valdReport.findMany({ where: { userId, state: "published" }, select: { id: true, reportDate: true } }),
    activeOverrides(userId),
  ]);

  const results: CheckupResult[] = [];
  const add = (kind: CheckupResultKind, id: string, dateKey: string | null, boughtSeparately = false) => {
    if (dateKey) results.push({ kind, id, dateKey, boughtSeparately });
  };
  // A blood retest is bought on its own, so it is an extra unless a doctor files it to the plan.
  for (const cycle of bloodCycles) add("BLOOD", cycle.id, cycle.resultDateKey, cycle.action === "retest");
  for (const scan of dexaScans) add("DEXA", scan.id, dayKey(scan.scanDate));
  for (const test of vo2Tests) add("VO2", test.id, dayKey(test.testedAt));
  for (const report of valdReports) add("VALD", report.id, dayKey(report.reportDate));

  return buildCheckups({
    planTier: plan.active ? plan.tier : null,
    periodStartedAt: plan.startedAt,
    results,
    overrides,
  });
}

export type CheckupActor = { id: string; role: string };

async function requireMember(userId: string): Promise<void> {
  const member = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!member || member.role !== "MEMBER") throw new CheckupError("Member not found", 404);
}

function findResult(checkups: Checkups, kind: CheckupResultKind, resultId: string): boolean {
  const inCheckup = checkups.checkups.some((checkup) =>
    checkup.parts.some((part) => part.kind === kind && part.result?.id === resultId)
  );
  return inCheckup || checkups.extras.some((extra) => extra.kind === kind && extra.id === resultId);
}

/**
 * Move one result to a check-up, mark it as an extra, or ("AUTO") return it to
 * the usual filing. The result must be one of this member's results in the
 * current plan year, and the check-up must include that kind of test.
 */
export async function moveCheckupResult(input: {
  userId: string;
  kind: unknown;
  resultId: unknown;
  target: unknown;
  note?: unknown;
  actor: CheckupActor;
}): Promise<Checkups> {
  await requireMember(input.userId);
  if (!isCheckupResultKind(input.kind) || typeof input.resultId !== "string" || !input.resultId) {
    throw new CheckupError("Choose a result to move");
  }
  const kind = input.kind;
  const resultId = input.resultId;
  const current = await loadCheckups(input.userId);
  if (!findResult(current, kind, resultId)) throw new CheckupError("That result is not in this plan year", 404);

  const clearing = input.target === "AUTO";
  const target = clearing ? null : parseMoveTarget(input.target);
  if (!clearing && (target === null || !moveTargets(current, kind).includes(target))) {
    throw new CheckupError("That check-up does not include this test");
  }

  const note = typeof input.note === "string" && input.note.trim() ? input.note.trim().slice(0, 500) : null;
  const now = new Date();
  const close = prisma.checkupOverride.updateMany({
    where: { userId: input.userId, resultKind: kind, resultId, clearedAt: null },
    data: { clearedAt: now, clearedByUserId: input.actor.id },
  });
  if (clearing || target === null) {
    await close;
  } else {
    await prisma.$transaction([
      close,
      prisma.checkupOverride.create({
        data: {
          userId: input.userId,
          resultKind: kind,
          resultId,
          target: String(target),
          note,
          setByUserId: input.actor.id,
          setByRole: input.actor.role,
        },
      }),
    ]);
  }
  return loadCheckups(input.userId);
}
