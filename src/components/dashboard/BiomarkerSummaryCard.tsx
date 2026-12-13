"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowRight, Lock } from "lucide-react";
import Link from "next/link";
import { VISIBLE_ORGAN_METABOLIC_HEALTH_PANELS } from "@/components/dashboard/OrganMetabolicHealthPanels";
import { cn } from "@/lib/utils";
import { ORGAN_CARE_CARD } from "@/lib/programs/catalog";
import { STATUS_LABEL } from "@/lib/biomarkers/status/vocabulary";

interface BiomarkerSummaryCardProps {
  /** Markers with a result on the current panel. Comes from the shared summary. */
  tested: number;
  optimal: number;
  suboptimal: number;
  outOfRange: number;
  lastUpdated: string;
  organCareEntitled?: boolean;
}

export function BiomarkerSummaryCard({
  tested,
  optimal,
  suboptimal,
  outOfRange,
  lastUpdated,
  organCareEntitled = true,
}: BiomarkerSummaryCardProps) {
  // The bar is drawn over classified results; the headline uses every tested marker.
  const total = optimal + suboptimal + outOfRange;
  const hasDate = Boolean(lastUpdated) && !Number.isNaN(new Date(lastUpdated).getTime());

  return (
    <Card className="min-w-0 max-w-full overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <CardTitle className="text-lg font-medium">Results Summary</CardTitle>
          {hasDate && (
            <span className="shrink-0 text-xs text-muted-foreground">
              As of{" "}
              {new Date(lastUpdated).toLocaleDateString("en-AU", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="min-w-0 space-y-6">
        {/* Stats Grid */}
        <div className="grid grid-cols-3 gap-4">
          <div className="mstatus-optimal rounded-xl border p-4 text-center">
            <div className="text-3xl font-bold tabular-nums">{optimal}</div>
            <div className="mt-1 text-xs">{STATUS_LABEL.optimal}</div>
          </div>
          <div className="mstatus-suboptimal rounded-xl border p-4 text-center">
            <div className="text-3xl font-bold tabular-nums">{suboptimal}</div>
            <div className="mt-1 text-xs">{STATUS_LABEL.suboptimal}</div>
          </div>
          <div className="mstatus-out-of-range rounded-xl border p-4 text-center">
            <div className="text-3xl font-bold tabular-nums">{outOfRange}</div>
            <div className="mt-1 text-xs">{STATUS_LABEL.out_of_range}</div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-2">
          <div className="flex justify-between text-sm gap-2">
            <span className="text-muted-foreground">Overall Status</span>
            <span className="font-medium shrink-0">
              {tested} {tested === 1 ? "biomarker" : "biomarkers"} tested
            </span>
          </div>
          <div className="h-3 bg-muted rounded-full overflow-hidden flex">
            <div
              className="mstatus-fill-optimal h-full transition-all"
              style={{ width: `${total ? (optimal / total) * 100 : 0}%` }}
            />
            <div
              className="mstatus-fill-suboptimal h-full transition-all"
              style={{ width: `${total ? (suboptimal / total) * 100 : 0}%` }}
            />
            <div
              className="mstatus-fill-out-of-range h-full transition-all"
              style={{ width: `${total ? (outOfRange / total) * 100 : 0}%` }}
            />
          </div>
        </div>

        {/* CTA + organ tiles (scroll inside card — do not widen the page) */}
        <div className="min-w-0 space-y-3">
          <Link href="/dashboard/health/biomarkers">
            <Button
              variant="outline"
              className="w-full group border-green-600 bg-green-600 text-white hover:border-green-700 hover:bg-green-700 hover:text-white"
            >
              View all biomarkers
              <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" />
            </Button>
          </Link>

          <div className="min-w-0 max-w-full overflow-x-auto overscroll-x-contain pb-1">
            <div className="flex w-max gap-2">
              {VISIBLE_ORGAN_METABOLIC_HEALTH_PANELS.map((panel) => {
                const Icon = panel.icon;
                const unlocked = organCareEntitled || panel.alwaysAvailable;
                const href = unlocked ? panel.href : ORGAN_CARE_CARD.quizRoute;
                return (
                  <Link
                    key={panel.href}
                    href={href}
                    title={
                      unlocked
                        ? panel.label
                        : "Add biomarkers to unlock these dashboards"
                    }
                    className={cn(
                      "flex w-[4.5rem] shrink-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-border bg-card p-2.5 transition-shadow",
                      unlocked
                        ? "hover:shadow-md"
                        : "opacity-45 grayscale"
                    )}
                  >
                    <div
                      className="flex h-8 w-8 items-center justify-center rounded-lg"
                      style={{ backgroundColor: `${panel.color}15` }}
                    >
                      {unlocked ? (
                        <Icon className="h-4 w-4" style={{ color: panel.color }} />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                    </div>
                    <span className="text-center text-[11px] leading-tight text-muted-foreground">
                      {panel.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
