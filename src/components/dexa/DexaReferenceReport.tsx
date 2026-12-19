"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bone,
  ChartPie,
  ChevronRight,
  Dumbbell,
  Flame,
  Scale,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { CategoryCard } from "@/components/dashboard/CategoryCard";
import { RangeBar } from "@/components/portal/status/RangeBar";
import { Sparkline } from "@/components/portal/status/Sparkline";
import { StatusBadge, StatusDot } from "@/components/portal/status/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useApi } from "@/hooks/useApi";
import type { MemberStatus } from "@/lib/biomarkers/status/vocabulary";
import { STATUS_LABEL } from "@/lib/biomarkers/status/vocabulary";
import { formatDexaChange, formatDexaNumber } from "@/lib/dexa/display";
import type { DexaNarrative } from "@/lib/dexa/interpret-types";
import {
  buildDexaReference,
  type DexaCategoryId,
  type DexaDemographics,
  type DexaMeasure,
  type DexaReferenceReport as DexaReferenceModel,
} from "@/lib/dexa/reference";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { buildDexaTrends, type DexaReportData, type DexaTrendSeries } from "@/lib/dexa/report";
import { cn } from "@/lib/utils";

interface DexaScanRow {
  id: string;
  scanDate: string;
  report: DexaReportData;
}

interface DexaPortalPayload {
  scans: DexaScanRow[];
  demographics?: DexaDemographics | null;
}

const CATEGORY_STYLE: Record<DexaCategoryId, { icon: LucideIcon; color: string }> = {
  body: { icon: Scale, color: "#65a30d" },
  metabolic: { icon: Flame, color: "#f97316" },
  muscle: { icon: Dumbbell, color: "#0891b2" },
  distribution: { icon: ChartPie, color: "#a855f7" },
  bone: { icon: Bone, color: "#64748b" },
  energy: { icon: Zap, color: "#eab308" },
};

type StatusFilter = "all" | MemberStatus;

/** A scan result with no published range is followed over time, so the badge says Tracked. */
const TRACKED_LABEL = "Tracked";

function dexaStatusLabel(status: MemberStatus): string {
  return status === "unclassified" ? TRACKED_LABEL : STATUS_LABEL[status];
}

const STATUS_TABS: Array<{ id: StatusFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "optimal", label: STATUS_LABEL.optimal },
  { id: "suboptimal", label: STATUS_LABEL.suboptimal },
  { id: "out_of_range", label: STATUS_LABEL.out_of_range },
  { id: "unclassified", label: TRACKED_LABEL },
];

function countsOf(measures: DexaMeasure[]) {
  return {
    tested: measures.length,
    optimal: measures.filter((measure) => measure.status === "optimal").length,
    suboptimal: measures.filter((measure) => measure.status === "suboptimal").length,
    outOfRange: measures.filter((measure) => measure.status === "out_of_range").length,
    unclassified: measures.filter((measure) => measure.status === "unclassified").length,
  };
}

function MeasureRow({
  measure,
  scanDate,
  onOpen,
}: {
  measure: DexaMeasure;
  scanDate: string;
  onOpen: (measure: DexaMeasure) => void;
}) {
  const history = [
    ...(measure.previous ? [{ value: measure.previous.value, status: measure.previous.status }] : []),
    { value: measure.value, status: measure.status },
  ];
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(measure)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(measure);
        }
      }}
      className="flex min-h-11 cursor-pointer flex-col gap-3 p-4 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center"
      aria-label={`${measure.label}, ${measure.display} ${measure.unit}, ${dexaStatusLabel(measure.status)}. Open details.`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <StatusDot status={measure.status} className="mt-1.5" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{measure.label}</p>
          <p className="text-xs text-muted-foreground">{dayKeyLabel(scanDate)}</p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 sm:contents">
        <div className="shrink-0 sm:w-36 sm:text-right">
          <p className="text-sm font-semibold tabular-nums text-foreground">
            {measure.display}
            <span className="ml-1 text-xs font-normal text-muted-foreground">{measure.unit}</span>
          </p>
          {measure.percentileLabel && (
            <p className="text-[11px] leading-snug text-muted-foreground">{measure.percentileLabel}</p>
          )}
        </div>
        <Sparkline points={history} className="hidden shrink-0 sm:block" label={`${measure.label} over time`} />
        {measure.segments.length > 0 ? (
          <div className="hidden w-44 shrink-0 md:block">
            <RangeBar segments={measure.segments} value={measure.value} status={measure.status} unit={measure.unit} />
          </div>
        ) : (
          <div className="hidden w-44 shrink-0 md:block" />
        )}
        <StatusBadge status={measure.status} label={dexaStatusLabel(measure.status)} className="shrink-0" />
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </div>
    </div>
  );
}

function MeasureDialog({
  measure,
  scanDate,
  onClose,
}: {
  measure: DexaMeasure | null;
  scanDate: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={measure !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        {measure && (
          <>
            <DialogHeader>
              <DialogTitle className="pr-6 font-serif text-xl">{measure.label}</DialogTitle>
              <DialogDescription>{dayKeyLabel(scanDate)}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-3xl font-semibold tabular-nums text-foreground">
                    {measure.display}
                    <span className="ml-2 text-base font-normal text-muted-foreground">{measure.unit}</span>
                  </p>
                  {measure.percentileLabel && (
                    <p className="mt-1 text-sm text-muted-foreground">{measure.percentileLabel}</p>
                  )}
                </div>
                <StatusBadge status={measure.status} label={dexaStatusLabel(measure.status)} size="md" />
              </div>
              {measure.segments.length > 0 && (
                <RangeBar
                  segments={measure.segments}
                  value={measure.value}
                  status={measure.status}
                  unit={measure.unit}
                  size="lg"
                />
              )}
              {measure.about && <p className="text-sm leading-relaxed text-foreground">{measure.about}</p>}
              {measure.concern && (
                <div className="rounded-xl border border-border bg-muted/40 p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Why it is flagged
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-foreground">{measure.concern}</p>
                </div>
              )}
              {measure.reference && <p className="text-sm leading-relaxed text-foreground">{measure.reference}</p>}
              {measure.note && <p className="text-sm leading-relaxed text-muted-foreground">{measure.note}</p>}
              {measure.providerPrinted && (
                <p className="text-sm leading-relaxed text-muted-foreground">{measure.providerPrinted}</p>
              )}
              {measure.previous && (
                <p className="text-sm text-muted-foreground">
                  Previously {measure.previous.display} {measure.unit} on {dayKeyLabel(measure.previous.date)}.
                </p>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The four headline numbers also shown on the Health scan page. */
function GlanceCards({
  glance,
}: {
  glance: DexaReferenceModel["glance"];
}) {
  if (glance.length === 0) return null;
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-serif text-xl text-foreground">At a glance</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          The headline numbers from this scan. Open each result below for the published comparison, when there is one.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {glance.map((card) => (
          <Card key={card.id}>
            <CardContent className="space-y-1 p-4">
              <p className="text-xs text-muted-foreground">{card.label}</p>
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {card.value}
                <span className="ml-1 text-sm font-normal text-muted-foreground">{card.unit}</span>
              </p>
              {card.detail && <p className="text-xs text-muted-foreground">{card.detail}</p>}
              {card.providerNote && <p className="text-xs text-muted-foreground">{card.providerNote}</p>}
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}

/** A series in grams reads better in kilograms on a card. */
function trendScale(series: DexaTrendSeries): { divide: number; unit: string; decimals: number } {
  return series.unit === "g"
    ? { divide: 1000, unit: "kg", decimals: 1 }
    : { divide: 1, unit: series.unit, decimals: series.decimals };
}

/** How the whole-body totals moved between scans. States the change and does not judge it. */
function Changes({ trends }: { trends: DexaTrendSeries[] }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-serif text-xl text-foreground">Change between scans</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Whole-body totals at each scan date, including earlier scans printed on your provider&apos;s report.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {trends.map((series) => {
          const scale = trendScale(series);
          const number = (value: number) => formatDexaNumber(value / scale.divide, scale.decimals, scale.decimals);
          const change = (value: number) => formatDexaChange(value / scale.divide, scale.decimals, scale.decimals);
          const [latest, ...earlier] = series.rows;
          const first = series.rows[series.rows.length - 1];
          return (
            <Card key={series.key}>
              <CardContent className="space-y-3 p-4">
                <div>
                  <p className="text-sm text-muted-foreground">{series.label}</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                    {number(latest.value)}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">{scale.unit}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{dayKeyLabel(latest.scanDate)}</p>
                </div>
                <dl className="space-y-1 border-t border-border pt-3 text-sm">
                  {latest.changePrevious !== null && earlier[0] && (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-muted-foreground">Since {dayKeyLabel(earlier[0].scanDate)}</dt>
                      <dd className="shrink-0 font-medium tabular-nums text-foreground">
                        {change(latest.changePrevious)} {scale.unit}
                        {latest.changePreviousPercent !== null && (
                          <span className="ml-1 font-normal text-muted-foreground">
                            ({formatDexaChange(latest.changePreviousPercent, 1, 1)}%)
                          </span>
                        )}
                      </dd>
                    </div>
                  )}
                  {latest.changeFirst !== null && series.rows.length > 2 && (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-muted-foreground">Since {dayKeyLabel(first.scanDate)}</dt>
                      <dd className="shrink-0 font-medium tabular-nums text-foreground">
                        {change(latest.changeFirst)} {scale.unit}
                        {latest.changeFirstPercent !== null && (
                          <span className="ml-1 font-normal text-muted-foreground">
                            ({formatDexaChange(latest.changeFirstPercent, 1, 1)}%)
                          </span>
                        )}
                      </dd>
                    </div>
                  )}
                  {earlier.map((row) => (
                    <div key={row.scanDate} className="flex items-baseline justify-between gap-3">
                      <dt className="text-muted-foreground">{dayKeyLabel(row.scanDate)}</dt>
                      <dd className="shrink-0 tabular-nums text-muted-foreground">
                        {number(row.value)} {scale.unit}
                      </dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

function GeorgeReading({ scanId }: { scanId: string }) {
  const [narrative, setNarrative] = useState<DexaNarrative | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setNarrative(null);
    setBanner(null);
    setError(null);
  }, [scanId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/portal/dexa/interpret", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scanId }),
      });
      const payload = (await response.json()) as {
        narrative?: DexaNarrative;
        banner?: string;
        error?: string;
      };
      if (!response.ok || !payload.narrative) {
        throw new Error(payload.error || "George's reading could not be loaded.");
      }
      setNarrative(payload.narrative);
      setBanner(payload.banner ?? null);
    } catch (err) {
      setNarrative(null);
      setError(err instanceof Error ? err.message : "George's reading could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [scanId]);

  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-xl text-foreground">George&apos;s reading</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            A plain-language reading of the graded numbers on this scan. Not a diagnosis.
          </p>
        </div>
        <Button type="button" variant="outline" className="min-h-11 w-full sm:w-auto" onClick={load} disabled={loading}>
          {loading ? "Writing…" : narrative ? "Refresh reading" : "Ask George"}
        </Button>
      </div>
      {error && <p className="text-sm text-muted-foreground">{error}</p>}
      {narrative && (
        <Card>
          <CardContent className="space-y-4 p-4 sm:p-5">
            {banner && <p className="text-xs leading-relaxed text-muted-foreground">{banner}</p>}
            <p className="font-serif text-lg text-foreground">{narrative.headline}</p>
            {narrative.sections.map((section) => (
              <div key={`${section.category}-${section.title}`} className="space-y-1">
                <h3 className="text-sm font-medium text-foreground">{section.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{section.body}</p>
              </div>
            ))}
            {narrative.raise.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-foreground">Worth raising</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground">
                  {narrative.raise.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>
            )}
            {narrative.limitations.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-foreground">Limits of this scan</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground">
                  {narrative.limitations.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </section>
  );
}

export function DexaReferenceReport() {
  const { data, error, isLoading } = useApi<DexaPortalPayload>("/api/portal/dexa");
  const scans = data?.scans ?? [];
  const demographics = data?.demographics ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<DexaCategoryId | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [openMeasure, setOpenMeasure] = useState<DexaMeasure | null>(null);
  const active = scans.find((scan) => scan.id === selectedId) ?? scans[0] ?? null;
  const previous = active ? scans.find((scan) => scan.scanDate < active.scanDate) ?? null : null;

  const report: DexaReferenceModel | null = useMemo(
    () =>
      active
        ? buildDexaReference(active.report, {
            previous: previous ? { scanDate: previous.scanDate, report: previous.report } : null,
            demographics,
          })
        : null,
    [active, previous, demographics]
  );

  const allMeasures = useMemo(() => report?.categories.flatMap((category) => category.measures) ?? [], [report]);
  const trends = useMemo(() => buildDexaTrends((data?.scans ?? []).map((scan) => scan.report)), [data]);
  const counts = countsOf(allMeasures);
  const visibleCategories = (report?.categories ?? [])
    .map((category) => ({
      ...category,
      measures: category.measures.filter((measure) => statusFilter === "all" || measure.status === statusFilter),
    }))
    .filter((category) => category.measures.length > 0)
    .filter((category) => categoryId === null || category.id === categoryId);

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading your scan…</p>;
  }
  if (error) {
    return <p className="text-sm text-muted-foreground">Your DEXA report could not be loaded. Refresh and try again.</p>;
  }
  if (!active || !report) {
    return (
      <Card>
        <CardContent className="space-y-3 py-8 text-center">
          <p className="text-sm text-muted-foreground">No DEXA scan is on file yet.</p>
          <Button asChild variant="outline" className="min-h-11">
            <Link href={MEMBER_ROUTES.dexa}>Open body composition</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const sexLabel = report.sex === "female" ? "Female" : report.sex === "male" ? "Male" : "Sex not recorded";
  const meta = [
    dayKeyLabel(report.scanDate),
    sexLabel,
    report.ageYears !== null ? `Age ${report.ageYears}` : null,
    report.heightCm !== null ? `${formatDexaNumber(report.heightCm, 0, 1)} cm` : null,
    report.weightKg !== null ? `${formatDexaNumber(report.weightKg, 1, 1)} kg` : null,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-3xl text-foreground">DEXA report</h1>
          <p className="mt-1 text-sm text-muted-foreground">{meta.join(" · ")}</p>
        </div>
        <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
          <Link href={MEMBER_ROUTES.dexa}>Open the full scan</Link>
        </Button>
      </div>

      {scans.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {scans.map((scan) => (
            <button
              key={scan.id}
              type="button"
              onClick={() => setSelectedId(scan.id)}
              className={cn(
                "min-h-11 shrink-0 rounded-full border px-4 text-sm",
                scan.id === active.id ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground"
              )}
            >
              {dayKeyLabel(scan.scanDate)}
            </button>
          ))}
        </div>
      )}

      <GlanceCards glance={report.glance} />

      <GeorgeReading scanId={active.id} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="px-4 py-3 text-center">
            <p className="text-2xl font-bold tabular-nums text-primary">{counts.tested}</p>
            <p className="text-xs text-muted-foreground">Measured</p>
          </CardContent>
        </Card>
        <Card className="mstatus-optimal">
          <CardContent className="px-4 py-3 text-center">
            <p className="text-2xl font-bold tabular-nums">{counts.optimal}</p>
            <p className="text-xs">{STATUS_LABEL.optimal}</p>
          </CardContent>
        </Card>
        <Card className="mstatus-suboptimal">
          <CardContent className="px-4 py-3 text-center">
            <p className="text-2xl font-bold tabular-nums">{counts.suboptimal}</p>
            <p className="text-xs">{STATUS_LABEL.suboptimal}</p>
          </CardContent>
        </Card>
        <Card className="mstatus-out-of-range">
          <CardContent className="px-4 py-3 text-center">
            <p className="text-2xl font-bold tabular-nums">{counts.outOfRange}</p>
            <p className="text-xs">{STATUS_LABEL.out_of_range}</p>
          </CardContent>
        </Card>
        <Card className="mstatus-unclassified">
          <CardContent className="px-4 py-3 text-center">
            <p className="text-2xl font-bold tabular-nums">{counts.unclassified}</p>
            <p className="text-xs">{TRACKED_LABEL}</p>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif text-xl text-foreground">Categories</h2>
          {categoryId && (
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setCategoryId(null)}>
              All categories
            </Button>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {report.categories.map((category) => {
            const style = CATEGORY_STYLE[category.id];
            const categoryCounts = countsOf(category.measures);
            return (
              <CategoryCard
                key={category.id}
                name={category.label}
                color={style.color}
                icon={style.icon}
                tested={categoryCounts.tested}
                optimal={categoryCounts.optimal}
                suboptimal={categoryCounts.suboptimal}
                outOfRange={categoryCounts.outOfRange}
                isActive={categoryId === category.id}
                onClick={() => {
                  setCategoryId((current) => (current === category.id ? null : category.id));
                  document.getElementById("dexa-results")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              />
            );
          })}
        </div>
      </div>

      <div id="dexa-results" className="scroll-mt-24 space-y-4">
        <Tabs value={statusFilter} onValueChange={(value) => setStatusFilter(value as StatusFilter)}>
          <div className="overflow-x-auto pb-1">
            <TabsList className="h-auto w-max gap-1">
              {STATUS_TABS.map((tab) => (
                <TabsTrigger key={tab.id} value={tab.id} className="min-h-11 text-xs sm:text-sm">
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        </Tabs>

        {visibleCategories.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              Nothing in this view. Choose another status or category.
            </CardContent>
          </Card>
        ) : (
          visibleCategories.map((category) => {
            const style = CATEGORY_STYLE[category.id];
            const Icon = style.icon;
            return (
              <section key={category.id} className="space-y-3">
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-xl"
                    style={{ backgroundColor: `${style.color}20` }}
                  >
                    <Icon className="h-5 w-5" style={{ color: style.color }} />
                  </div>
                  <div>
                    <h2 className="text-lg font-medium text-foreground">{category.label}</h2>
                    <p className="text-xs text-muted-foreground">{category.about}</p>
                  </div>
                </div>
                <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                  {category.measures.map((measure) => (
                    <MeasureRow key={measure.id} measure={measure} scanDate={report.scanDate} onOpen={setOpenMeasure} />
                  ))}
                </div>
              </section>
            );
          })
        )}
      </div>

      {trends.length > 0 && <Changes trends={trends} />}

      <div className="space-y-2">
        <h2 className="text-sm font-medium text-foreground">Where the ranges come from</h2>
        <ul className="space-y-2">
          {report.sources.map((source) => (
            <li key={source.title} className="text-sm leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">{source.title}. </span>
              {source.detail}
            </li>
          ))}
        </ul>
      </div>

      <MeasureDialog measure={openMeasure} scanDate={report.scanDate} onClose={() => setOpenMeasure(null)} />
    </div>
  );
}
