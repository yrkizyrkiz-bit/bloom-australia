import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildHealthRecords, parseRecordId, toRecordSummary } from "@/lib/portal/records";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * GET /api/portal/records          every record on the member's file
 * GET /api/portal/records?id=DATE  one record with its results
 *
 * A record is one blood test, built from the results already stored. The
 * signed-in member only ever sees their own. Read-only.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;

    const rawId = new URL(request.url).searchParams.get("id");
    const recordId = rawId === null ? null : parseRecordId(rawId);
    if (rawId !== null && !recordId) {
      return NextResponse.json({ error: "Record not found" }, { status: 404, headers: NO_STORE });
    }

    const member = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, gender: true },
    });
    if (!member) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // A member's whole results history is a few hundred rows at most, and
    // loading all of it keeps "latest" right for a single record too.
    const results = await prisma.biomarkerResult.findMany({
      where: { userId },
      select: { id: true, biomarkerId: true, value: true, testedAt: true },
    });
    const all = buildHealthRecords(results, member.gender);

    if (recordId) {
      const record = all.find((candidate) => candidate.id === recordId);
      if (!record) {
        return NextResponse.json({ error: "Record not found" }, { status: 404, headers: NO_STORE });
      }
      return NextResponse.json({ record }, { headers: NO_STORE });
    }

    const records = all.map(toRecordSummary);
    return NextResponse.json({ records }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/records] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
