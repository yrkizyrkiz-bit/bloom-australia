import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getAllEntitlements } from "@/lib/membership/entitlement-service";
import { isProgramKey, normalizeProgramKey } from "@/lib/membership/keys";
import { prisma } from "@/lib/prisma";
import { savePortalQuizSubmission } from "@/lib/portal-quiz-submissions";

/** Saves the quiz that follows a program purchase. The member is already entitled. */
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const programKey = normalizeProgramKey(typeof body?.programKey === "string" ? body.programKey : null);
    if (!programKey || !isProgramKey(programKey)) {
      return NextResponse.json({ error: "Unknown program" }, { status: 400 });
    }

    const entitlements = await getAllEntitlements(session.user.id);
    const entitled = entitlements.some(
      (row) => row.type === "PROGRAM" && row.key === programKey && row.status !== "INACTIVE"
    );
    if (!entitled) {
      const slot = await prisma.includedCareSlot.findUnique({ where: { userId: session.user.id } });
      const reserved = slot?.status === "RESERVED" && slot.programKey === programKey;
      if (!reserved) {
        return NextResponse.json({ error: "Purchase this program before the quiz" }, { status: 403 });
      }
    }

    await savePortalQuizSubmission({
      userId: session.user.id,
      programKey,
      answers: body?.answers ?? {},
      intent: "program_subscription",
      result: { paid: entitled, quizAfterPurchase: true },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[portal/program-quiz]", error);
    const message = error instanceof Error ? error.message : "Could not save the quiz";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
