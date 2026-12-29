"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bone, ChevronDown, Dumbbell, FileText, Flame, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAuth } from "@/contexts/AuthContext";
import { useApi } from "@/hooks/useApi";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { DexaLimbBreakdown } from "@/components/dexa/DexaLimbBreakdown";
import { DexaRichText } from "@/components/dexa/DexaRichText";
import { DexaSpecMetricRow } from "@/components/dexa/DexaSpecMetricRow";
import { DEXA_SPEC_CATEGORY_LABEL, DEXA_SPEC_CATEGORY_ORDER, specMetricsForCategory } from "@/lib/dexa/spec-catalogue";
import { categoryCounts } from "@/lib/dexa/spec-metrics";
import type { DexaSpecAnalysis, DexaSpecCategory, DexaSpecMetric } from "@/lib/dexa/spec-types";
import type { DexaScanView } from "@/lib/dexa/service";
import { HealthCheckReportLink } from "@/components/portal/health-check/HealthCheckReportLink";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { cn } from "@/lib/utils";

interface PortalDexaPayload {
  scans: DexaScanView[];
  analyses?: Record<string, DexaSpecAnalysis | null>;
}

const CATEGORY_BANNER: Record<DexaSpecCategory, string> = {
  muscle_longevity: "from-[#3d4a34] via-[#5c6b4a] to-[#8a9a72]",
  metabolic_health: "from-[#3f4f46] via-[#6b7d62] to-[#c4a574]",
  bone_health: "from-[#2f3a44] via-[#4d6270] to-[#8aa0ad]",
};

const CATEGORY_ICON = {
  muscle_longevity: Dumbbell,
  metabolic_health: Flame,
  bone_health: Bone,
} as const;

function memberChip(firstName?: string | null, lastName?: string | null): string {
  const name = [firstName, lastName].filter(Boolean).join(" ").trim();
  return (name || "Member").toUpperCase();
}

function CategoryPanel({
  category,
  metrics,
  interpretation,
  recommendations,
}: {
  category: DexaSpecCategory;
  metrics: DexaSpecMetric[];
  interpretation: [string, string];
  recommendations: string[];
}) {
  const [open, setOpen] = useState(true);
  const keys = specMetricsForCategory(category).map((metric) => metric.key);
  const rows = keys.flatMap((key) => metrics.filter((metric) => metric.key === key));
  const counts = categoryCounts(metrics, keys);
  const Icon = CATEGORY_ICON[category];
  const panelId = `dexa-${category}-panel`;
  const headerId = `dexa-${category}-header`;

  return (
    <section className="space-y-4">
      <div
        className={cn(
          "flex h-32 items-end rounded-2xl bg-gradient-to-br px-5 py-4 text-white",
          CATEGORY_BANNER[category]
        )}
      >
        <h2 className="font-serif text-2xl">{DEXA_SPEC_CATEGORY_LABEL[category]}</h2>
      </div>

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
        <button
          type="button"
          id={headerId}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="flex w-full items-center gap-3 bg-neutral-100 px-4 py-3 text-left"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-neutral-700">
            <Icon className="h-4 w-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 font-medium text-neutral-900">
            {DEXA_SPEC_CATEGORY_LABEL[category]} (DEXA)
          </span>
          <span className="flex items-center gap-2 text-xs tabular-nums text-neutral-600" aria-label="Status counts">
            <span className="text-emerald-700">{counts.optimal}</span>
            <span className="text-amber-700">{counts.suboptimal}</span>
            <span className="text-red-700">{counts.outOfRange}</span>
          </span>
          <ChevronDown className={cn("h-4 w-4 text-neutral-500 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
        {open ? (
          <div id={panelId} role="region" aria-labelledby={headerId} className="space-y-4 px-4 py-2">
            <div className="grid gap-x-8 md:grid-cols-2">
              {rows.map((metric) => (
                <DexaSpecMetricRow key={metric.key} metric={metric} />
              ))}
            </div>
            {category === "muscle_longevity" ? <DexaLimbBreakdown metrics={metrics} /> : null}
          </div>
        ) : (
          <div id={panelId} hidden />
        )}
      </div>

      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-500">Results interpretation</h3>
          <div className="space-y-3 text-[15px] leading-7 text-neutral-600">
            {interpretation.map((paragraph) => (
              <p key={paragraph}>
                <DexaRichText text={paragraph} />
              </p>
            ))}
          </div>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-500">What this means for you</h3>
          <ul className="list-disc space-y-3 pl-5 text-[15px] leading-7 text-neutral-600">
            {recommendations.map((item) => (
              <li key={item}>
                <DexaRichText text={item} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/** Spec member results page: hero, summary, three categories, next steps, original PDF. */
export function DexaAnalysisReport({ closeHref = MEMBER_ROUTES.reports }: { closeHref?: string }) {
  const { user } = useAuth();
  const { data, isLoading, error, refetch } = useApi<PortalDexaPayload>("/api/portal/dexa");
  const [scanId, setScanId] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const scans = data?.scans ?? [];
  const scan = scans.find((entry) => entry.id === scanId) ?? scans[0] ?? null;
  const analysis = scan ? data?.analyses?.[scan.id] ?? null : null;
  const pdf = scan?.documents[0] ?? null;
  const reviewer = analysis?.reviewer;
  const narrative = analysis?.narrative;

  const pdfHref = useMemo(() => {
    if (!scan || !pdf) return null;
    return `/api/portal/dexa/${scan.id}/files/${pdf.index}?inline=1`;
  }, [scan, pdf]);

  if (isLoading && !data) return <ListPageSkeleton label="Loading your DEXA analysis" />;
  if (error) {
    return <PortalErrorState title="We could not load your DEXA analysis" onRetry={refetch} />;
  }
  if (!scan || !analysis || !narrative) {
    return (
      <PortalEmptyState
        icon={Bone}
        title="No DEXA analysis on your file yet"
        message="After a DEXA scan, your care team adds the reviewed report here."
      />
    );
  }

  return (
    <div className="-mx-4 -mt-6 bg-[#f4f4f2] sm:-mx-6 lg:-mx-8">
      <div className="px-6 pt-4">
        <HealthCheckReportLink />
      </div>
      <Link
        href={closeHref}
        className="fixed right-4 top-20 z-40 flex h-10 w-10 items-center justify-center rounded-full bg-white text-neutral-800 shadow-md md:top-6"
        aria-label="Close DEXA analysis"
      >
        <X className="h-4 w-4" />
      </Link>

      <header className="relative flex min-h-[90vh] flex-col items-center justify-center bg-[radial-gradient(circle_at_top,#6d7d5c,transparent_42%),linear-gradient(160deg,#2c3628,#4a5840_55%,#1f261c)] px-6 py-16 text-center text-white">
        <p className="absolute left-6 top-6 font-serif text-xl">sanative</p>
        {scans.length > 1 ? (
          <div className="absolute right-16 top-6 flex gap-2">
            {scans.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => {
                  setScanId(entry.id);
                  setReportOpen(false);
                }}
                className={cn(
                  "rounded-full px-3 py-1 text-xs",
                  entry.id === scan.id ? "bg-white text-neutral-900" : "bg-white/15 text-white"
                )}
              >
                {entry.scanDate}
              </button>
            ))}
          </div>
        ) : null}
        <p className="font-mono text-xs tracking-[0.22em]">{memberChip(user?.firstName, user?.lastName)}</p>
        <h1 className="mt-6 max-w-3xl font-serif text-4xl leading-tight md:text-5xl">
          Your DEXA insights are ready
        </h1>
        <p className="mt-4 max-w-xl text-sm text-white/80">
          Body composition and bone density from your {scan.scanDate} scan.
        </p>
        <div className="mt-8 flex items-center gap-3 rounded-full bg-white/10 px-4 py-2 text-left">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-sm font-medium">
            {(reviewer?.name ?? "S").slice(0, 1)}
          </span>
          <span>
            <span className="block text-sm font-medium">Reviewed by {reviewer?.name ?? "your Sanative clinician"}</span>
            <span className="block text-xs text-white/70">{reviewer?.credentials ?? "Sanative clinical reviewer"}</span>
          </span>
        </div>
      </header>

      <section className="bg-white px-6 py-16">
        <p className="mx-auto max-w-[975px] text-center text-[20px] font-semibold leading-8 text-neutral-500 md:text-[28px] md:leading-10">
          <DexaRichText text={narrative.overallSummary} keyClassName="font-semibold text-neutral-950" />
        </p>
      </section>

      <div className="mx-auto max-w-[975px] px-4 py-10 sm:px-6">
        <div className="mb-10 flex flex-col items-center">
          <span className="h-10 w-px bg-neutral-300" aria-hidden />
          <span className="h-2 w-2 bg-neutral-400" aria-hidden />
          <h2 className="mt-4 text-lg font-bold text-neutral-900">Your DEXA Insights</h2>
          <p className="text-sm text-neutral-500">Here&apos;s what we found</p>
        </div>

        <div className="space-y-12">
          {DEXA_SPEC_CATEGORY_ORDER.map((category) => {
            const section = narrative.categories.find((entry) => entry.key === category);
            return (
              <CategoryPanel
                key={category}
                category={category}
                metrics={analysis.metrics}
                interpretation={section?.interpretation ?? ["", ""]}
                recommendations={section?.recommendations ?? []}
              />
            );
          })}
        </div>
      </div>

      <section className="bg-white px-6 py-16">
        <p className="text-center text-xs font-semibold uppercase tracking-[0.18em] text-neutral-400">What&apos;s Next</p>
        <h2 className="mt-2 text-center font-serif text-3xl text-neutral-900">Next steps and actions</h2>
        <p className="mx-auto mt-6 max-w-[975px] text-center text-[20px] font-semibold leading-8 text-neutral-500 md:text-[28px] md:leading-10">
          <DexaRichText text={narrative.nextSteps} keyClassName="font-semibold text-neutral-950" />
        </p>
      </section>

      <section className="bg-white px-4 py-8 sm:px-6">
        {pdfHref ? (
          <div className="flex justify-center">
            <Button
              type="button"
              onClick={() => setReportOpen(true)}
              className="h-11 rounded-full bg-[#2c3628] px-6 text-sm font-medium text-white shadow-sm hover:bg-[#3d4a38]"
            >
              <FileText className="h-4 w-4" aria-hidden />
              Original scan report
            </Button>
          </div>
        ) : (
          <p className="text-center text-sm text-neutral-500">The original scan report is not on file for this scan.</p>
        )}
      </section>

      <Sheet open={reportOpen} onOpenChange={setReportOpen}>
        <SheetContent side="right" className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-xl md:max-w-2xl lg:max-w-3xl">
          <SheetHeader className="border-b border-neutral-200 px-5 py-4 pr-12 text-left">
            <SheetTitle className="font-serif text-xl font-normal">Original scan report</SheetTitle>
            <SheetDescription>
              {scan.scanDate}
              {scan.report.provider ? ` · ${scan.report.provider}` : ""}
            </SheetDescription>
          </SheetHeader>
          {pdfHref ? (
            <>
              <iframe title="Original scan report" src={pdfHref} className="min-h-0 w-full flex-1 bg-neutral-100" />
              <div className="flex justify-end border-t border-neutral-200 px-5 py-3">
                <a href={`/api/portal/dexa/${scan.id}/files/${pdf!.index}`} className="text-sm font-medium underline">
                  Download PDF
                </a>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <p className="px-6 py-3 text-center text-xs text-neutral-500">
        Any question?{" "}
        <Link href={MEMBER_ROUTES.careTeam} className="font-medium text-neutral-800 underline underline-offset-2">
          ask George
        </Link>
      </p>
    </div>
  );
}
