"use client";

import { DexaLimbBreakdown } from "@/components/dexa/DexaLimbBreakdown";
import { DexaRichText } from "@/components/dexa/DexaRichText";
import { DexaSpecMetricRow } from "@/components/dexa/DexaSpecMetricRow";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DEXA_SPEC_CATEGORY_ORDER, specMetricsForCategory } from "@/lib/dexa/spec-catalogue";
import { categoryCounts } from "@/lib/dexa/spec-metrics";
import type { DexaSpecAnalysis, DexaSpecNarrative } from "@/lib/dexa/spec-types";
import { dayKeyLabel } from "@/lib/portal/date-labels";

interface DexaMemberNarrativeSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scanDate: string;
  published: boolean;
  analysis: DexaSpecAnalysis | null;
}

/** Staff view of the same DEXA results and written analysis the member received. */
export function DexaMemberNarrativeSheet({
  open,
  onOpenChange,
  scanDate,
  published,
  analysis,
}: DexaMemberNarrativeSheetProps) {
  const narrative: DexaSpecNarrative | null = analysis?.narrative ?? null;
  const metrics = analysis?.metrics ?? [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex h-full w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-xl md:max-w-2xl">
        <SheetHeader className="border-b border-border px-5 py-4 pr-12 text-left">
          <SheetTitle>Member DEXA report</SheetTitle>
          <SheetDescription>
            {published
              ? `The same results and written analysis for the ${dayKeyLabel(scanDate)} scan.`
              : `The results and written analysis on the ${dayKeyLabel(scanDate)} scan. This scan is not published yet.`}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {!narrative ? (
            <p className="text-sm text-muted-foreground">
              This scan has no written analysis on file.
            </p>
          ) : (
            <div className="space-y-8">
              {analysis?.reviewer ? (
                <p className="text-sm text-muted-foreground">
                  Reviewed by {analysis.reviewer.name}
                  {analysis.reviewer.credentials ? ` · ${analysis.reviewer.credentials}` : ""}
                </p>
              ) : null}

              <section className="space-y-2">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Overall summary</h3>
                <p className="text-[15px] leading-7 text-foreground">
                  <DexaRichText text={narrative.overallSummary} />
                </p>
              </section>

              {DEXA_SPEC_CATEGORY_ORDER.map((key) => {
                const category = narrative.categories.find((entry) => entry.key === key);
                if (!category) return null;
                const keys = specMetricsForCategory(key).map((metric) => metric.key);
                const rows = keys.flatMap((metricKey) => metrics.filter((metric) => metric.key === metricKey));
                const counts = categoryCounts(metrics, keys);
                return (
                  <section key={category.key} className="space-y-4">
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <h3 className="font-serif text-xl text-foreground">{category.label}</h3>
                      <p className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground" aria-label="Status counts">
                        <span className="text-emerald-700">{counts.optimal} optimal</span>
                        <span className="text-amber-700">{counts.suboptimal} suboptimal</span>
                        <span className="text-red-700">{counts.outOfRange} out of range</span>
                      </p>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Results</h4>
                      {rows.length > 0 ? (
                        <div className="space-y-3">
                          <div className="rounded-xl border border-border px-4">
                            {rows.map((metric) => (
                              <DexaSpecMetricRow key={metric.key} metric={metric} tone="admin" />
                            ))}
                          </div>
                          {category.key === "muscle_longevity" ? (
                            <DexaLimbBreakdown metrics={metrics} tone="admin" />
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">No results are on file for this category.</p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                        Results interpretation
                      </h4>
                      <div className="space-y-3 text-[15px] leading-7 text-foreground">
                        {category.interpretation.map((paragraph) => (
                          <p key={paragraph}>
                            <DexaRichText text={paragraph} />
                          </p>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                        Recommendations
                      </h4>
                      <ul className="list-disc space-y-3 pl-5 text-[15px] leading-7 text-foreground">
                        {category.recommendations.map((item) => (
                          <li key={item}>
                            <DexaRichText text={item} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  </section>
                );
              })}

              <section className="space-y-2">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Next steps and actions
                </h3>
                <p className="text-[15px] leading-7 text-foreground">
                  <DexaRichText text={narrative.nextSteps} />
                </p>
              </section>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
