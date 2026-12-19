import { NextRequest, NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { loadDexaFactsForMember } from "@/lib/dexa/interpret-context";
import { generateDexaReading, readingIsMemberSafe } from "@/lib/dexa/interpret";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * POST /api/portal/dexa/interpret: George's reading of one DEXA scan.
 * Body: { scanId?: string }. Returns narrative only when verify passes.
 */
export async function POST(request: NextRequest) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    if (!process.env.ANTHROPIC_API_KEY) {
      return NextResponse.json(
        { error: "George's reading is not configured on this server." },
        { status: 503, headers: NO_STORE }
      );
    }

    const body = (await request.json().catch(() => ({}))) as { scanId?: string };
    const loaded = await loadDexaFactsForMember(member.id, body.scanId ?? null);
    if (!loaded) {
      return NextResponse.json({ error: "No DEXA scan is on file." }, { status: 404, headers: NO_STORE });
    }

    const result = await generateDexaReading(loaded.facts);
    if (!readingIsMemberSafe(result.flags)) {
      return NextResponse.json(
        {
          error: "George's reading could not be verified against your results. Please try again later.",
          flags: result.flags,
        },
        { status: 422, headers: NO_STORE }
      );
    }

    return NextResponse.json(
      {
        scanDate: loaded.facts.scanDate,
        narrative: result.narrative,
        repaired: result.repaired,
        banner:
          "This is George's reading of the numbers on file. It is not a diagnosis. Your practitioner reads the same results with your full history.",
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[api/portal/dexa/interpret]", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "The reading could not be written." },
      { status: 500, headers: NO_STORE }
    );
  }
}
