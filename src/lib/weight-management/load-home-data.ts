import { prisma } from "@/lib/prisma";
import { STAGE_DESCRIPTIONS } from "@/lib/portal-context";
import { resolveWeightManagementClinicalStatus } from "@/lib/programs/quizzes/weight-management-clinical-quiz";
import { findCurrentWeightGoal, overlayGoalWithActivePlan } from "@/lib/weight-management/apply-weight-plan";
import {
  defaultPlanTargetDate,
  parsePlanDate,
  resolveQuizTargetWeightKg,
} from "@/lib/weight-management/quiz-goal-defaults";
import {
  getDateKeyInTimezone,
  resolveMemberTimeZone,
  startOfZonedWeekMonday,
} from "@/lib/australia-timezone";
import { scoreRingWeek, startOfWeekMonday, toDateKey } from "@/lib/weight-management/score-ring-week";
import { weeklyAveragesFromWeightLogs } from "@/lib/program/program-week";
import { isWeightManagementApproved } from "@/lib/weight-management/ring-approval";
import { loadPortalConsultation } from "@/lib/program-journey/load-portal-consultation";
import { shouldPromptWeeklyCheckIn } from "@/lib/weight-management/weekly-check-in-eligibility";

const TESTS_TRACKING_STATUSES = [
  "APPROVED_PENDING_TESTS",
  "TESTS_ORDERED",
  "AWAITING_TESTS",
  "RESULTS_RECEIVED",
  "FINAL_DOCTOR_REVIEW",
];

const STAGE_META: Record<string, { stage: string; description: string }> = {
  LEAD: { stage: "pre-consultation", description: STAGE_DESCRIPTIONS.LEAD },
  ONBOARDING_PENDING: { stage: "onboarding", description: STAGE_DESCRIPTIONS.ONBOARDING_PENDING },
  ONBOARDING_COMPLETE: { stage: "onboarding", description: STAGE_DESCRIPTIONS.ONBOARDING_COMPLETE },
  ACTIVE: { stage: "active", description: STAGE_DESCRIPTIONS.ACTIVE },
  APPROVED: { stage: "approved", description: STAGE_DESCRIPTIONS.APPROVED },
};

function stageFor(journeyStatus: string) {
  if (STAGE_META[journeyStatus]) return STAGE_META[journeyStatus];
  const description = STAGE_DESCRIPTIONS[journeyStatus] || "Status unknown";
  if (
    journeyStatus === "AWAITING_DOCTOR_CALL" ||
    journeyStatus === "CONSULT_COMPLETED" ||
    journeyStatus === "AWAITING_DOCTOR_DECISION"
  ) {
    return { stage: "consultation", description };
  }
  return { stage: "unknown", description };
}

function weeklyAveragesFromLogs(logs: Array<{ measuredAt: Date; weight: number }>) {
  return weeklyAveragesFromWeightLogs(logs).map(({ week, avgWeight }) => ({ week, avgWeight }));
}

function goalProgressFromQuiz(
  quizData: unknown,
  startedAt: Date | undefined,
  startWeight: number | null,
  currentWeight: number | null
) {
  const quiz =
    quizData && typeof quizData === "object" ? (quizData as Record<string, unknown>) : null;
  const start = startWeight ?? currentWeight;
  if (start == null) return null;
  const target = resolveQuizTargetWeightKg({
    storedTargetWeight: quiz?.targetWeight,
    currentWeight: start,
    weightLossGoal: typeof quiz?.weightLossGoal === "string" ? quiz.weightLossGoal : null,
  });
  if (target == null) return null;
  const begun = startedAt ?? new Date();
  const latest = currentWeight ?? start;
  const totalToLose = start - target;
  const actualLost = start - latest;
  return {
    startWeight: start,
    targetWeight: target,
    startDate: begun.toISOString(),
    targetDate: `${defaultPlanTargetDate(begun)}T00:00:00.000Z`,
    weeklyTargetLoss: null,
    hasDoctorPlan: false,
    percentComplete:
      totalToLose > 0 ? Math.min(100, Math.max(0, Math.round((actualLost / totalToLose) * 100))) : 0,
    remainingToLose: Math.round(Math.max(0, latest - target) * 10) / 10,
    actualLost: Math.round(actualLost * 10) / 10,
  };
}

function buildCheckInStatus(
  checkIns: Array<{ weekNumber: number; checkedInAt: Date }>,
  programStart: Date | null | undefined
) {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const currentWeek = Math.ceil(
    ((now.getTime() - startOfYear.getTime()) / (1000 * 60 * 60 * 24) + startOfYear.getDay() + 1) / 7
  );

  const lastCheckIn = checkIns[0];
  const lastCheckInDate = lastCheckIn ? new Date(lastCheckIn.checkedInAt) : null;
  const checkInNeeded = shouldPromptWeeklyCheckIn({
    programStart: programStart ?? null,
    lastCheckInAt: lastCheckInDate,
    now,
  });

  let currentStreak = 0;
  const checkInWeeks = new Set(checkIns.map((c) => c.weekNumber));
  for (let week = currentWeek; week > 0; week--) {
    if (checkInWeeks.has(week)) {
      currentStreak++;
    } else if (week === currentWeek && !checkInNeeded) {
      continue;
    } else {
      break;
    }
  }

  return {
    checkInNeeded,
    streaks: { current: currentStreak },
  };
}

/** Slim progress for the home page — weekly averages only, not full log dumps. */
function buildSlimProgress(input: {
  weightLogs: Array<{ measuredAt: Date; weight: number }>;
  exerciseLogs: Array<{
    loggedAt: Date;
    durationMinutes: number;
    caloriesBurned: number | null;
  }>;
  checkIns: Array<{ checkedInAt: Date }>;
  activeGoal: Awaited<ReturnType<typeof prisma.weightGoal.findFirst>>;
  activePlan: {
    startWeight: number | null;
    targetWeight: number | null;
    targetDate: string | Date | null;
    weeklyTargetLoss: number | null;
  } | null;
  days: number;
  timeZone?: string;
}) {
  const { weightLogs, exerciseLogs, checkIns, days } = input;
  const timeZone = input.timeZone;
  const dateKeyFor = (value: Date | string) =>
    timeZone ? getDateKeyInTimezone(value, timeZone) : toDateKey(value);
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const goal = input.activeGoal
    ? overlayGoalWithActivePlan(input.activeGoal, input.activePlan)
    : null;
  const recentLogs = weightLogs.filter((log) => log.measuredAt >= startDate);
  const goalStart = parsePlanDate(goal?.startDate);
  const chartLogs =
    goalStart != null ? weightLogs.filter((log) => log.measuredAt >= goalStart) : recentLogs;

  const currentWeight = weightLogs[weightLogs.length - 1]?.weight || null;
  const startWeight = goal?.startWeight ?? recentLogs[0]?.weight ?? currentWeight;
  const weightChange =
    currentWeight && startWeight ? Math.round((currentWeight - startWeight) * 10) / 10 : 0;

  const weeklyAverages = weeklyAveragesFromLogs(chartLogs);

  const weekStart = timeZone ? startOfZonedWeekMonday(new Date(), timeZone) : startOfWeekMonday();
  const elapsedWeekDays = Math.min(
    7,
    Math.max(1, Math.floor((Date.now() - weekStart.getTime()) / (1000 * 60 * 60 * 24)) + 1)
  );
  const exerciseThisWeek = exerciseLogs.filter((log) => log.loggedAt >= weekStart);
  const weightsThisWeek = weightLogs.filter((log) => log.measuredAt >= weekStart);
  const totalCaloriesBurned = exerciseThisWeek.reduce((sum, l) => sum + (l.caloriesBurned || 0), 0);
  const exerciseDays = new Set(exerciseThisWeek.map((l) => dateKeyFor(l.loggedAt))).size;
  const weightLogDays = new Set(weightsThisWeek.map((l) => dateKeyFor(l.measuredAt))).size;
  const checkedInThisWeek = checkIns.some((c) => c.checkedInAt >= weekStart);
  const consistencyScore = Math.round(
    (weightLogDays / elapsedWeekDays) * 40 +
      (exerciseDays / elapsedWeekDays) * 40 +
      (checkedInThisWeek ? 20 : 0)
  );
  const totalExerciseMinutes = exerciseThisWeek.reduce((sum, l) => sum + l.durationMinutes, 0);

  let goalProgress = null;
  const planned = goal ?? (
    input.activePlan?.startWeight != null &&
    input.activePlan.targetWeight != null
      ? {
          startWeight: input.activePlan.startWeight,
          targetWeight: input.activePlan.targetWeight,
          startDate: goalStart ?? new Date(),
          targetDate: input.activePlan.targetDate ?? new Date(),
        }
      : null
  );
  if (planned) {
    const latest = currentWeight ?? planned.startWeight;
    const totalToLose = planned.startWeight - planned.targetWeight;
    const actualLost = planned.startWeight - latest;
    goalProgress = {
      startWeight: planned.startWeight,
      targetWeight: planned.targetWeight,
      startDate: new Date(planned.startDate).toISOString(),
      targetDate: new Date(planned.targetDate).toISOString(),
      weeklyTargetLoss: input.activePlan?.weeklyTargetLoss ?? null,
      hasDoctorPlan: Boolean(input.activePlan),
      percentComplete:
        totalToLose > 0
          ? Math.min(100, Math.max(0, Math.round((actualLost / totalToLose) * 100)))
          : 0,
      remainingToLose: Math.round(Math.max(0, latest - planned.targetWeight) * 10) / 10,
      actualLost: Math.round(actualLost * 10) / 10,
      reached: latest <= planned.targetWeight,
    };
  }

  return {
    summary: {
      currentWeight,
      startWeight,
      weightChange,
      totalExerciseMinutes,
      totalCaloriesBurned,
      exerciseDays,
      consistencyScore: Math.min(100, consistencyScore),
    },
    goalProgress,
    weightProgress: {
      weeklyAverages,
    },
  };
}

type RingWeekContext = {
  preferences?: {
    dailyCalorieGoal: number | null;
    dailyExerciseMin: number | null;
    ringPlanActivatedAt: Date | null;
  } | null;
  activePlan?: {
    dailyCalorieGoal?: number | null;
    dailyExerciseMin?: number | null;
    weeklyTargetLoss?: number | null;
  } | null;
  member?: { journeyStatus: string | null; approvalStatus: string | null; timezone?: string | null } | null;
  programStartedAt?: Date | null;
  activeGoalMeta?: { weeklyTargetLoss: number | null; startDate: Date } | null;
  weekWeights?: Array<{ measuredAt: Date }>;
  weekExercises?: Array<{
    loggedAt: Date;
    durationMinutes: number;
    intensity?: string | null;
  }>;
  deviceTimeZone?: string | null;
  storedTimeZone?: string | null;
};

/** Always return a week. Grey it until the doctor approves the program. */
export async function loadRingWeek(userId: string, ctx?: RingWeekContext) {
  const storedTimeZone =
    ctx?.storedTimeZone ??
    ctx?.member?.timezone ??
    (
      await prisma.user.findUnique({
        where: { id: userId },
        select: { timezone: true },
      })
    )?.timezone ??
    null;
  const timeZone = resolveMemberTimeZone(ctx?.deviceTimeZone, storedTimeZone);
  const weekStart = startOfZonedWeekMonday(new Date(), timeZone);

  const [preferences, activePlan, member, program, activeGoalMeta, weights, meals, exercises, doses] =
    await Promise.all([
      ctx?.preferences !== undefined
        ? Promise.resolve(ctx.preferences)
        : prisma.weightManagementPreferences.findUnique({
            where: { userId },
            select: {
              dailyCalorieGoal: true,
              dailyExerciseMin: true,
              ringPlanActivatedAt: true,
            },
          }),
      ctx?.activePlan !== undefined
        ? Promise.resolve(ctx.activePlan)
        : prisma.weightManagementPlan.findFirst({
            where: { userId, status: "ACTIVE" },
            orderBy: { version: "desc" },
          }),
      ctx?.member !== undefined
        ? Promise.resolve(ctx.member)
        : prisma.user.findUnique({
            where: { id: userId },
            select: { journeyStatus: true, approvalStatus: true, timezone: true },
          }),
      ctx?.programStartedAt !== undefined
        ? Promise.resolve(
            ctx.programStartedAt ? { startedAt: ctx.programStartedAt } : null
          )
        : prisma.memberProgram.findUnique({
            where: { userId },
            select: { startedAt: true },
          }),
      ctx?.activeGoalMeta !== undefined
        ? Promise.resolve(ctx.activeGoalMeta)
        : prisma.weightGoal.findFirst({
            where: { userId, status: "IN_PROGRESS" },
            select: { weeklyTargetLoss: true, startDate: true },
          }),
      ctx?.weekWeights
        ? Promise.resolve(ctx.weekWeights)
        : prisma.weightLog.findMany({
            where: { userId, measuredAt: { gte: weekStart } },
            select: { measuredAt: true },
          }),
      prisma.mealLog.findMany({
        where: { userId, loggedAt: { gte: weekStart } },
        select: { loggedAt: true, calories: true },
      }),
      ctx?.weekExercises
        ? Promise.resolve(ctx.weekExercises)
        : prisma.exerciseLog.findMany({
            where: { userId, loggedAt: { gte: weekStart } },
            select: { loggedAt: true, durationMinutes: true, intensity: true },
          }),
      prisma.medicationDose.findMany({
        where: { treatment: { userId }, scheduledAt: { gte: weekStart } },
        select: { scheduledAt: true, takenAt: true },
      }),
    ]);

  const locked = !isWeightManagementApproved(member?.journeyStatus, member?.approvalStatus);
  const programStartedAt =
    (program && "startedAt" in program ? program.startedAt : null) ||
    preferences?.ringPlanActivatedAt ||
    activeGoalMeta?.startDate ||
    null;

  return {
    ...scoreRingWeek(
      { weights, meals, exercises, doses },
      {
        dailyCalorieGoal: preferences?.dailyCalorieGoal ?? activePlan?.dailyCalorieGoal ?? 1800,
        dailyExerciseMin: preferences?.dailyExerciseMin ?? activePlan?.dailyExerciseMin ?? 30,
        weeklyTargetLoss: activePlan?.weeklyTargetLoss ?? activeGoalMeta?.weeklyTargetLoss ?? null,
      },
      new Date(),
      { programStartedAt, timeZone }
    ),
    locked,
  };
}

export async function loadWeightManagementHome(
  userId: string,
  options?: { deviceTimeZone?: string | null }
) {
  const [user, prescription, intake, pendingTestsTasks, preferences, doctorSetGoal] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          journeyStatus: true,
          subscriptionStatus: true,
          approvalStatus: true,
          timezone: true,
        },
      }),
      prisma.prescription.findFirst({
        where: { patientId: userId, category: "WEIGHT_MANAGEMENT", status: "ACTIVE" },
        select: { id: true, scriptStatus: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.weightManagementIntake.findFirst({
        where: { userId },
        select: { scheduledAt: true, quizData: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.careCommunication.findMany({
        where: {
          userId,
          type: "PATHOLOGY_REQUEST",
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
        select: { id: true, subject: true, status: true, dueDate: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.weightManagementPreferences.findUnique({
        where: { userId },
        select: {
          hasCompletedOnboarding: true,
          dailyCalorieGoal: true,
          dailyExerciseMin: true,
          ringPlanActivatedAt: true,
          weightUnit: true,
        },
      }),
      prisma.weightGoal.findFirst({
        where: { userId, status: { in: ["IN_PROGRESS", "ACHIEVED"] } },
        select: { id: true },
        orderBy: { createdAt: "desc" },
      }),
    ]);

  if (!user) return null;

  const journeyStatus = user.journeyStatus || "LEAD";
  const stageInfo = stageFor(journeyStatus);
  const isApproved = isWeightManagementApproved(journeyStatus, user.approvalStatus);
  const hasTestsTracking =
    TESTS_TRACKING_STATUSES.includes(journeyStatus) ||
    user.approvalStatus === "APPROVED_WITH_TESTS" ||
    pendingTestsTasks.length > 0;
  const isActive = journeyStatus === "ACTIVE";

  let hasCompletedOnboarding = preferences?.hasCompletedOnboarding === true;
  if (!hasCompletedOnboarding && doctorSetGoal) {
    await prisma.weightManagementPreferences.upsert({
      where: { userId },
      update: { hasCompletedOnboarding: true },
      create: { userId, hasCompletedOnboarding: true, weightUnit: "KG" },
    });
    hasCompletedOnboarding = true;
  }

  const shouldShowOnboarding =
    journeyStatus === "ONBOARDING_PENDING" ||
    journeyStatus === "ONBOARDING_COMPLETE" ||
    journeyStatus === "ACTIVE";
  const showOnboarding = shouldShowOnboarding && !hasCompletedOnboarding;

  const days = 90;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const timeZone = resolveMemberTimeZone(options?.deviceTimeZone, user.timezone);
  const memberCtx = {
    journeyStatus: user.journeyStatus,
    approvalStatus: user.approvalStatus,
    timezone: user.timezone,
  };

  let progress = null;
  let checkInStatus = null;
  let ringWeek = null;
  let scheduledConsultation = null;

  const ringsPromise = loadRingWeek(userId, {
    preferences,
    member: memberCtx,
    deviceTimeZone: options?.deviceTimeZone,
    storedTimeZone: user.timezone,
  }).catch((error) => {
    console.error("[ringWeek]", error);
    return null;
  });

  if (isActive) {
    const [rings, weightLogs, exerciseLogs, checkIns, activeGoal, activePlan] = await Promise.all([
      ringsPromise,
      prisma.weightLog.findMany({
        where: { userId, measuredAt: { gte: startDate } },
        select: { measuredAt: true, weight: true },
        orderBy: { measuredAt: "asc" },
      }),
      prisma.exerciseLog.findMany({
        where: { userId, loggedAt: { gte: startDate } },
        select: {
          loggedAt: true,
          durationMinutes: true,
          caloriesBurned: true,
          intensity: true,
        },
        orderBy: { loggedAt: "desc" },
      }),
      prisma.weeklyCheckIn.findMany({
        where: { userId },
        orderBy: { weekNumber: "desc" },
        take: 12,
        select: { weekNumber: true, checkedInAt: true },
      }),
      findCurrentWeightGoal(userId),
      prisma.weightManagementPlan.findFirst({
        where: { userId, status: "ACTIVE" },
        orderBy: { version: "desc" },
        select: {
          startWeight: true,
          targetWeight: true,
          targetDate: true,
          weeklyTargetLoss: true,
          dailyCalorieGoal: true,
          dailyExerciseMin: true,
        },
      }),
    ]);

    ringWeek = rings;
    const goalStart = activeGoal?.startDate;
    const chartWeightLogs =
      goalStart && goalStart < startDate
        ? await prisma.weightLog.findMany({
            where: { userId, measuredAt: { gte: goalStart } },
            select: { measuredAt: true, weight: true },
            orderBy: { measuredAt: "asc" },
          })
        : weightLogs;
    progress = buildSlimProgress({
      weightLogs: chartWeightLogs,
      exerciseLogs,
      checkIns,
      activeGoal,
      activePlan,
      days,
      timeZone,
    });
    if (progress && !progress.goalProgress) {
      progress = {
        ...progress,
        goalProgress: goalProgressFromQuiz(
          intake?.quizData,
          intake?.createdAt,
          progress.summary.startWeight,
          progress.summary.currentWeight,
        ),
      };
    }

    checkInStatus = buildCheckInStatus(checkIns, activeGoal?.startDate ?? null);
  } else {
    const [rings, consultation] = await Promise.all([
      ringsPromise,
      loadPortalConsultation(userId, journeyStatus),
    ]);
    ringWeek = rings;
    scheduledConsultation = consultation;
  }

  return {
    journeyStatus: {
      journeyStatus,
      stage: stageInfo.stage,
      stageDescription: stageInfo.description,
      isApproved,
      approvalStatus: user.approvalStatus,
      hasPrescription: prescription !== null,
      isActive,
      pendingTests: false,
      hasTestsTracking,
      testsTrackingInfo: hasTestsTracking
        ? {
            message: "Blood tests are being tracked for your ongoing care",
            tasks: pendingTestsTasks.map((task) => ({
              id: task.id,
              subject: task.subject,
              status: task.status,
              dueDate: task.dueDate?.toISOString() || null,
            })),
            count: pendingTestsTasks.length,
          }
        : null,
      consultation: scheduledConsultation,
    },
    showOnboarding,
    clinicalAssessment: {
      status: resolveWeightManagementClinicalStatus(
        intake?.quizData && typeof intake.quizData === "object"
          ? (intake.quizData as Record<string, unknown>)
          : null
      ),
    },
    progress,
    checkInStatus,
    ringWeek,
  };
}
