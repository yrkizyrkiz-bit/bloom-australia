"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, FileText, HeartPulse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import type { HealthCheckRecordStatus } from "@/lib/health-check/fulfilment-shared";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { cn } from "@/lib/utils";

const cardShadow = "shadow-[0_18px_40px_-24px_rgba(26,26,26,0.55)]";

function formatDay(iso: string | null | undefined) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatDateKey(key: string | null | undefined) {
  if (!key) return null;
  return formatDay(`${key}T00:00:00.000Z`);
}

/** Member Health Check record — same booking-record language as DEXA and VO2. */
export function HealthCheckRecordView() {
  const searchParams = useSearchParams();
  const healthCheckId = searchParams.get("id")?.trim() || null;
  const fulfilmentUrl = healthCheckId
    ? `/api/portal/health-check/fulfilment?id=${encodeURIComponent(healthCheckId)}`
    : "/api/portal/health-check/fulfilment";
  const { data, isLoading, error, refetch } = useApi<{ status: HealthCheckRecordStatus }>(fulfilmentUrl);

  const status = data?.status ?? null;
  const record = status?.record ?? null;
  const currentStep = status?.steps.find((step) => step.state === "CURRENT") ?? null;
  const purchasedLabel = formatDay(record?.purchasedAt);
  const testedLabel = formatDateKey(record?.resultDateKey);
  const earlier = useMemo(
    () => (status?.records ?? []).filter((row) => row.id !== record?.id),
    [record?.id, status?.records]
  );

  if (isLoading && !status) return <ListPageSkeleton label="Loading your Health Check record" />;
  if (error) {
    return <PortalErrorState title="We could not load your Health Check record" onRetry={refetch} />;
  }

  if (!status?.purchased || !record) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="font-serif text-3xl tracking-tight text-[#34412f]">Sanative Health Check</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#5c7a52] sm:text-base">
            Your Health Check record opens when you purchase Sanative Health Check.
          </p>
        </div>
        <Button asChild className="rounded-full bg-[#34412f] text-[#f8f4ec] hover:bg-[#2c3628]">
          <Link href={`${MEMBER_ROUTES.services}/health-check`}>Open Sanative Health Check</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <span className="mt-1 flex h-10 w-10 items-center justify-center rounded-full bg-[#5c7a52]/15 text-[#34412f]">
          <HeartPulse className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <h1 className="font-serif text-3xl tracking-tight text-[#34412f]">{status.title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#5c7a52] sm:text-base">
            {status.doctorReportReady
              ? "Your doctor report is ready. It is linked to this dated health test."
              : status.resultsReady
                ? "Your results are on file for this health test. Your doctor report will attach here once it is released."
                : currentStep
                  ? `Current step: ${currentStep.title}.`
                  : "Follow the same steps as your health plan."}
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="space-y-5">
          <section
            className={cn(
              "rounded-[28px] border border-[#e6ebe3] border-t-[3px] border-t-[#5c7a52] bg-gradient-to-br from-[#f4f7f2] via-[#f8f4ec] to-[#eef3ea] p-5 text-[#34412f] sm:p-6",
              cardShadow
            )}
          >
            <span className="inline-flex w-fit rounded-full bg-[#5c7a52]/15 px-3 py-1 text-xs font-medium text-[#34412f]">
              {status.doctorReportReady
                ? "Report ready"
                : status.resultsReady
                  ? "Results on file"
                  : currentStep?.title ?? "In progress"}
            </span>
            <h2 className="mt-3 font-serif text-2xl leading-tight tracking-tight">
              {testedLabel
                ? `Health test on ${testedLabel}`
                : purchasedLabel
                  ? `Purchased ${purchasedLabel}`
                  : "Your Health Check"}
            </h2>
            <p className="mt-3 text-sm text-[#5c7a52]">
              {testedLabel
                ? "This record is linked to the results and doctor report for that test date."
                : "This record follows your health plan until the blood test results are on file."}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              {currentStep?.href ? (
                <Button asChild className="rounded-full bg-[#34412f] text-[#f8f4ec] hover:bg-[#2c3628]">
                  <Link href={currentStep.href}>{currentStep.actionLabel}</Link>
                </Button>
              ) : null}
              {status.resultsHref ? (
                <Button asChild variant="outline" className="rounded-full">
                  <Link href={status.resultsHref}>View results</Link>
                </Button>
              ) : null}
              {status.doctorReportHref ? (
                <Button asChild variant="outline" className="rounded-full">
                  <Link href={status.doctorReportHref}>View doctor report</Link>
                </Button>
              ) : null}
              <Button asChild variant="ghost" className="rounded-full text-[#5c7a52]">
                <Link href={status.journeyHref}>Open health plan</Link>
              </Button>
            </div>
          </section>

          <dl className={cn("divide-y divide-[#e6ebe3] rounded-[28px] border border-[#e6ebe3] bg-white text-sm", cardShadow)}>
            <DetailRow label="Purchased" value={purchasedLabel ?? "—"} />
            <DetailRow label="Health test" value={testedLabel ?? "Waiting for results"} />
            <DetailRow
              label="Doctor report"
              value={status.doctorReportReady ? "Linked to this test" : "Waiting for doctor review"}
            />
          </dl>

          {earlier.length > 0 ? (
            <section className={cn("rounded-[28px] border border-[#e6ebe3] bg-white p-5 sm:p-6", cardShadow)}>
              <h3 className="font-serif text-2xl tracking-tight text-[#34412f]">Earlier health tests</h3>
              <ul className="mt-4 space-y-3">
                {earlier.map((row) => (
                  <li key={row.id}>
                    <Link
                      href={row.recordHref}
                      className="flex items-center justify-between rounded-2xl border border-[#e6ebe3] px-4 py-3 text-sm text-[#34412f] hover:bg-[#f4f7f2]"
                    >
                      <span>
                        {formatDateKey(row.resultDateKey) ?? formatDay(row.purchasedAt) ?? row.packageName}
                      </span>
                      <span className="text-[#5c7a52]">
                        {row.doctorReportReady ? "Report ready" : row.resultsHref ? "Results on file" : "In progress"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <aside className="flex gap-3 rounded-[28px] border border-[#e6ebe3] bg-[#f4f7f2] px-4 py-3.5">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#5c7a52]" aria-hidden />
            <p className="text-sm text-[#5c7a52]">
              Each later Health Check opens its own record, so every result stays linked to the dated test.
            </p>
          </aside>
        </div>

        <aside
          className={cn(
            "h-fit rounded-[28px] border border-[#e6ebe3] bg-gradient-to-br from-[#f4f7f2] via-[#f8f4ec] to-[#eef3ea] p-4 text-[#34412f] sm:p-5",
            cardShadow
          )}
        >
          <span className="inline-flex w-fit rounded-full bg-[#5c7a52]/15 px-3 py-1 text-[11px] font-medium tracking-wide text-[#34412f]">
            Your progress
          </span>
          <ol className="mt-4 space-y-3">
            {status.steps.map((step) => (
              <ProgressStep
                key={step.id}
                title={step.title}
                detail={step.note ?? (step.state === "CURRENT" ? step.actionLabel : undefined)}
                active={step.state === "CURRENT"}
                done={step.state === "DONE"}
                muted={step.state === "UPCOMING" || step.state === "SKIPPED"}
              />
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-4 py-3.5 sm:px-5">
      <dt className="text-xs text-[#7e9a72]">{label}</dt>
      <dd className="font-medium text-[#34412f]">{value}</dd>
    </div>
  );
}

function ProgressStep({
  title,
  detail,
  active,
  done,
  muted,
}: {
  title: string;
  detail?: string;
  active?: boolean;
  done?: boolean;
  muted?: boolean;
}) {
  return (
    <li className="flex gap-3">
      <span className="relative flex w-3 justify-center">
        <span
          className={cn("mt-1 h-full w-0.5 rounded-full", active ? "bg-[#5c7a52]" : "bg-[#cdd8c6]")}
          aria-hidden
        />
      </span>
      <div className="min-w-0 rounded-2xl border border-[#e6ebe3] bg-white/80 px-3 py-2.5">
        <p className={cn("text-sm font-medium", muted ? "text-[#7e9a72]" : "text-[#34412f]")}>{title}</p>
        {detail ? <p className="mt-0.5 text-xs text-[#5c7a52]">{detail}</p> : null}
        {active || done ? (
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#5c7a52]">
            <CheckCircle2 className="h-3 w-3" aria-hidden />
            {done ? "Completed" : "Current"}
          </span>
        ) : null}
      </div>
    </li>
  );
}
