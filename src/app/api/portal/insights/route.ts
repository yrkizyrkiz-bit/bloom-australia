import { NextResponse } from "next/server";
import { pickInsightsDate, previousInsightsDate } from "@/lib/portal/insight-findings";
import { isDayKey, loadBiomarkerSummaryForDate, loadInsightsDates, loadInsightsSummary } from "@/lib/portal/insights-service";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * GET /api/portal/insights?date=YYYY-MM-DD
 * The signed-in member's blood tests, the one being shown (the newest unless
 * a date is asked for), its results summary, and the previous test's summary
 * for "what changed".
 */
export async function GET(request: Request) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const requested = new URL(request.url).searchParams.get("date");
    const dates = await loadInsightsDates(member.id);
    const selected = pickInsightsDate(dates, isDayKey(requested) ? requested : null);
    if (!selected) {
      return NextResponse.json({ dates: [], selected: null, summary: null, previous: null }, { headers: NO_STORE });
    }
    const previousDate = previousInsightsDate(dates, selected.dateKey);
    const [summary, previousSummary] = await Promise.all([
      loadInsightsSummary(member.id, selected.dateKey, selected.dateKey === dates[0].dateKey),
      previousDate ? loadBiomarkerSummaryForDate(member.id, previousDate.dateKey) : Promise.resolve(null),
    ]);
    return NextResponse.json(
      {
        dates,
        selected: selected.dateKey,
        summary,
        previous: previousDate && previousSummary ? { dateKey: previousDate.dateKey, summary: previousSummary } : null,
      },
      { headers: NO_STORE }
    );
  } catch {
    console.error("[api/portal/insights] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
