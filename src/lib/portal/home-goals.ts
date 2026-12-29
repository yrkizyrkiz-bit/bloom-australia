import { prisma } from "@/lib/prisma";
import { goalPlainEnglishText } from "@/lib/goals/plain-english";
import type { HomeGoalCard } from "@/lib/portal/home-client-cache";

export type { HomeGoalCard };

/** Active goals for the Home Goals card. Read only. */
export async function loadHomeGoals(userId: string): Promise<HomeGoalCard[]> {
  const goals = await prisma.healthGoal.findMany({
    where: { userId, status: "IN_PROGRESS" },
    include: {
      biomarker: { select: { name: true, shortName: true, unit: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return goals.map((goal) => ({
    id: goal.id,
    plainEnglish: goalPlainEnglishText(goal.plainEnglish, {
      biomarkerId: goal.biomarkerId,
      name: goal.biomarker.shortName || goal.biomarker.name,
      currentValue: goal.currentValue,
      targetValue: goal.targetValue,
      unit: goal.biomarker.unit,
    }),
  }));
}
