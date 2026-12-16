import { syncPublishedOnboarding } from "@/lib/portal/care-journey-service";
import { prisma } from "@/lib/prisma";
import {
  buildHealthBackgroundPrefill,
  declarationProgress,
  type HealthBackgroundRecord,
  type PrefillSource,
} from "@/lib/portal/health-background";

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function toRecord(row: {
  ethnicity: string | null;
  countryOfBirth: string | null;
  occupation: string | null;
  healthGoals: string | null;
  healthConcerns: string | null;
  allergies: boolean | null;
  allergiesDetails: string | null;
  conditions: boolean | null;
  conditionsDetails: string | null;
  medications: boolean | null;
  medicationsDetails: string | null;
  specialistCare: boolean | null;
  specialistCareDetails: string | null;
  familyHistory: boolean | null;
  familyHistoryDetails: string | null;
  otherNames: boolean | null;
  otherNamesDetails: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  emergencyRelation: string | null;
  prefilledFrom: string | null;
  completedAt: Date | null;
}): HealthBackgroundRecord {
  return {
    ethnicity: row.ethnicity,
    countryOfBirth: row.countryOfBirth,
    occupation: row.occupation,
    healthGoals: row.healthGoals,
    healthConcerns: row.healthConcerns,
    allergies: row.allergies,
    allergiesDetails: row.allergiesDetails,
    conditions: row.conditions,
    conditionsDetails: row.conditionsDetails,
    medications: row.medications,
    medicationsDetails: row.medicationsDetails,
    specialistCare: row.specialistCare,
    specialistCareDetails: row.specialistCareDetails,
    familyHistory: row.familyHistory,
    familyHistoryDetails: row.familyHistoryDetails,
    otherNames: row.otherNames,
    otherNamesDetails: row.otherNamesDetails,
    emergencyName: row.emergencyName,
    emergencyPhone: row.emergencyPhone,
    emergencyRelation: row.emergencyRelation,
    prefilledFrom: row.prefilledFrom,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

/** Read quiz snapshots. This never writes to a quiz or intake table. */
async function prefillSources(userId: string): Promise<PrefillSource[]> {
  const [intake, programMember, quizzes] = await Promise.all([
    prisma.weightManagementIntake.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { quizData: true },
    }),
    prisma.programMember.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { program: true, intakeData: true },
    }),
    prisma.portalQuizSubmission.findMany({
      where: { userId },
      orderBy: { submittedAt: "desc" },
      take: 12,
      select: { programKey: true, answers: true },
    }),
  ]);

  const sources: PrefillSource[] = [];
  if (asObject(intake?.quizData)) {
    sources.push({ label: "weight management quiz", data: intake?.quizData });
  } else if (programMember?.program === "WEIGHT_MANAGEMENT" && asObject(programMember.intakeData)) {
    sources.push({ label: "weight management quiz", data: programMember.intakeData });
  }
  for (const quiz of quizzes) {
    if (!asObject(quiz.answers)) continue;
    sources.push({ label: `${quiz.programKey} quiz`, data: quiz.answers });
  }
  return sources;
}

/** The member's background, creating and prefilling it the first time it is opened. */
export async function loadHealthBackground(userId: string): Promise<HealthBackgroundRecord> {
  const existing = await prisma.memberHealthBackground.findUnique({ where: { userId } });
  if (existing?.prefilledAt) return toRecord(existing);

  const prefill = buildHealthBackgroundPrefill(await prefillSources(userId));
  const now = new Date();
  const data = {
    ...prefill.record,
    prefilledFrom: prefill.record.prefilledFrom,
    prefilledAt: now,
    completedAt: declarationProgress(prefill.record).complete ? now : null,
  };

  const saved = existing
    ? await prisma.memberHealthBackground.update({
        where: { userId },
        data,
      })
    : await prisma.memberHealthBackground.create({
        data: { userId, ...data },
      });
  return toRecord(saved);
}

export async function saveHealthBackground(
  userId: string,
  record: HealthBackgroundRecord
): Promise<HealthBackgroundRecord> {
  const now = new Date();
  const data = {
    ethnicity: record.ethnicity,
    countryOfBirth: record.countryOfBirth,
    occupation: record.occupation,
    healthGoals: record.healthGoals,
    healthConcerns: record.healthConcerns,
    allergies: record.allergies,
    allergiesDetails: record.allergiesDetails,
    conditions: record.conditions,
    conditionsDetails: record.conditionsDetails,
    medications: record.medications,
    medicationsDetails: record.medicationsDetails,
    specialistCare: record.specialistCare,
    specialistCareDetails: record.specialistCareDetails,
    familyHistory: record.familyHistory,
    familyHistoryDetails: record.familyHistoryDetails,
    otherNames: record.otherNames,
    otherNamesDetails: record.otherNamesDetails,
    emergencyName: record.emergencyName,
    emergencyPhone: record.emergencyPhone,
    emergencyRelation: record.emergencyRelation,
    completedAt: declarationProgress(record).complete ? now : null,
  };

  const saved = await prisma.memberHealthBackground.upsert({
    where: { userId },
    create: { userId, ...data, prefilledAt: now },
    update: data,
  });
  if (saved.completedAt) await syncPublishedOnboarding(userId);
  return toRecord(saved);
}
