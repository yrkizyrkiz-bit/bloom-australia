import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  healthBackgroundChanged,
  parseHealthBackgroundPatch,
} from "@/lib/portal/health-background";
import { loadHealthBackground, saveHealthBackground } from "@/lib/portal/health-background-service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

async function memberId(): Promise<{ id: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (session.user.role !== "MEMBER") {
    return NextResponse.json(
      { error: "Health background is for member accounts" },
      { status: 403, headers: NO_STORE }
    );
  }
  return { id: session.user.id };
}

/** GET /api/portal/health-background: the member's current record, prefilled once from quizzes. */
export async function GET() {
  try {
    const member = await memberId();
    if (member instanceof NextResponse) return member;
    const background = await loadHealthBackground(member.id);
    return NextResponse.json({ background }, { headers: NO_STORE });
  } catch (error) {
    console.error(
      "[api/portal/health-background] GET failed:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** PATCH /api/portal/health-background: save the member's edits. Quizzes are not changed. */
export async function PATCH(request: NextRequest) {
  try {
    const member = await memberId();
    if (member instanceof NextResponse) return member;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Nothing to save" }, { status: 400, headers: NO_STORE });
    }
    const parsed = parseHealthBackgroundPatch(body);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE });
    }

    const current = await loadHealthBackground(member.id);
    if (!healthBackgroundChanged(current, parsed.record)) {
      return NextResponse.json({ background: current, saved: false }, { headers: NO_STORE });
    }
    const background = await saveHealthBackground(member.id, {
      ...parsed.record,
      prefilledFrom: current.prefilledFrom,
    });
    return NextResponse.json({ background, saved: true }, { headers: NO_STORE });
  } catch (error) {
    console.error(
      "[api/portal/health-background] PATCH failed:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
