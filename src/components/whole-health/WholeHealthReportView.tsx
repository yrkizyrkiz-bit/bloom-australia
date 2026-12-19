"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bone,
  CalendarCheck,
  CircleDashed,
  ClipboardList,
  Flame,
  HeartPulse,
  Leaf,
  Link2,
  ListChecks,
  MessageCircleQuestion,
  NotebookPen,
  Repeat,
  ShieldCheck,
  Sparkles,
  Sprout,
  type LucideIcon,
} from "lucide-react";
import { StatusBadge } from "@/components/portal/status/StatusBadge";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { cn } from "@/lib/utils";
import { pillarLabel } from "@/lib/whole-health/pillars";
import {
  WHOLE_HEALTH_NOTICE,
  type BackgroundItem,
  type NextStepKind,
  type PillarId,
  type SourceKind,
  type WholeHealthFacts,
  type WholeHealthGroup,
  type WholeHealthMetric,
  type WholeHealthNarrative,
  type WholeHealthPillar,
} from "@/lib/whole-health/types";
import { MetricCard, MetricChip } from "./MetricCard";

const CARD = "rounded-2xl border border-border bg-card";
const GEORGE = "rounded-2xl border border-[#bcd3bd] bg-[#f3f8ec] text-[#173c32]";
const SECTION = "scroll-mt-24 space-y-4";
/** A row that scrolls sideways on a phone and wraps on anything wider. */
const CHIP_ROW =
  "-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible";
const EYEBROW = "text-xs font-medium uppercase tracking-wide text-muted-foreground";

const PILLAR_ICON: Record<PillarId, LucideIcon> = {
  cardiovascular: HeartPulse,
  metabolic: Flame,
  musculoskeletal: Bone,
  cancer: ShieldCheck,
  organ: Activity,
  other: Leaf,
};

const SOURCE_HREF: Record<SourceKind, string> = {
  blood: MEMBER_ROUTES.records,
  dexa: MEMBER_ROUTES.dexa,
  vo2: MEMBER_ROUTES.vo2,
  vald: MEMBER_ROUTES.vald,
};

const STEP_KIND: Record<NextStepKind, { label: string; icon: LucideIcon }> = {
  habit: { label: "Everyday habits", icon: Sprout },
  discuss: { label: "To go through with your practitioner", icon: MessageCircleQuestion },
  retest: { label: "Worth measuring again", icon: Repeat },
  track: { label: "Keep a record of", icon: NotebookPen },
};
const STEP_ORDER: readonly NextStepKind[] = ["habit", "discuss", "retest", "track"];

type MemberNarrative = Omit<WholeHealthNarrative, "clinicianSummary">;

export interface WholeHealthReportViewProps {
  facts: WholeHealthFacts;
  /** George's writing. Null until a practitioner has released it. */
  narrative: MemberNarrative | null;
  /** Shown above the report: where George's insights stand, and the button to ask for them. */
  status?: ReactNode;
  /** "Reviewed by Dr … · 3 Dec 2026", once released. */
  reviewedLine?: string | null;
  /** False in the staff preview: results are not linked to the member's own pages. */
  link?: boolean;
}

function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** A source label inside a sentence: "blood tests", but "DEXA scan" and "VO2 max test" keep their capitals. */
function inSentence(label: string): string {
  return /^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);
}

function metricsOf(facts: WholeHealthFacts, ids: readonly string[]): WholeHealthMetric[] {
  return ids.map((id) => facts.metrics[id]).filter((metric): metric is WholeHealthMetric => Boolean(metric));
}

function Cited({ facts, ids, link }: { facts: WholeHealthFacts; ids: readonly string[]; link: boolean }) {
  const metrics = metricsOf(facts, ids);
  if (metrics.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2" aria-label="Results this rests on">
      {metrics.map((metric) => (
        <li key={metric.id} className="max-w-full">
          <MetricChip metric={metric} link={link} />
        </li>
      ))}
    </ul>
  );
}

function GeorgeLabel({ children = "George's read" }: { children?: ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-[#3a4c2c]">
      <Sparkles className="h-3.5 w-3.5" aria-hidden />
      {children}
    </p>
  );
}

/* ---------- Profile ---------- */

function answerText(item: BackgroundItem, none: string): string {
  if (item.answer === "unanswered") return "Not answered";
  if (item.answer === "no") return none;
  return item.details ?? "Yes, no details given";
}

function ProfileSection({ facts, link }: { facts: WholeHealthFacts; link: boolean }) {
  const { profile, counts } = facts;
  const rows: Array<[string, string | null]> = [
    ["Age", profile.ageYears !== null ? `${profile.ageYears} years` : null],
    ["Sex", profile.sex === "female" ? "Female" : profile.sex === "male" ? "Male" : null],
    ["Ethnicity", profile.ethnicity],
    ["Country of birth", profile.countryOfBirth],
    ["Occupation", profile.occupation],
  ];
  const cards: Array<[string, string]> = [
    ["Current conditions", answerText(profile.conditions, "None reported")],
    ["Medicines", answerText(profile.medications, "None reported")],
    ["Allergies", answerText(profile.allergies, "None reported")],
    ["Family history", answerText(profile.familyHistory, "None reported")],
    ["Specialist care", answerText(profile.specialistCare, "None reported")],
  ];
  const readings: Array<{ status: "out_of_range" | "suboptimal" | "optimal" | "unclassified"; count: number }> = [
    { status: "out_of_range", count: counts.outOfRange },
    { status: "suboptimal", count: counts.suboptimal },
    { status: "optimal", count: counts.optimal },
  ];
  if (counts.unclassified > 0) readings.push({ status: "unclassified", count: counts.unclassified });

  return (
    <section id="wh-profile" className={SECTION} aria-labelledby="wh-profile-title">
      <div>
        <h2 id="wh-profile-title" className="font-serif text-xl text-foreground sm:text-2xl">
          Your health profile
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Who these results belong to, in your own words.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={cn(CARD, "p-5 sm:p-6")}>
          <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className={cn("break-words", value ? "text-foreground" : "text-muted-foreground")}>
                  {value ?? "Not on file"}
                </dd>
              </div>
            ))}
          </dl>
          {(profile.goals || profile.concerns) && (
            <div className="mt-5 space-y-3 border-t border-border pt-4 text-sm">
              {profile.goals && (
                <div>
                  <p className={EYEBROW}>Your goals</p>
                  <p className="mt-1 break-words text-foreground">{profile.goals}</p>
                </div>
              )}
              {profile.concerns && (
                <div>
                  <p className={EYEBROW}>Your concerns</p>
                  <p className="mt-1 break-words text-foreground">{profile.concerns}</p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className={cn(CARD, "p-5 sm:p-6")}>
          <p className={EYEBROW}>Latest blood results</p>
          {counts.tested > 0 ? (
            <>
              <ul className="mt-3 grid grid-cols-3 gap-2 max-[359px]:grid-cols-1">
                {readings.map(({ status, count }) => (
                  <li key={status} className="rounded-xl border border-border bg-background p-3">
                    <p className="text-2xl font-semibold tabular-nums leading-none text-foreground">{count}</p>
                    <StatusBadge status={status} className="mt-2" />
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">
                {`${plural(counts.tested, "marker")} on your latest blood test.`}
                {counts.promptReview > 0 ? ` ${plural(counts.promptReview, "result")} flagged for prompt review.` : ""}
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">No blood test results on file yet.</p>
          )}
        </div>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value]) => (
          <li key={label} className={cn(CARD, "p-4")}>
            <p className={EYEBROW}>{label}</p>
            <p
              className={cn(
                "mt-1.5 break-words text-sm",
                value === "Not answered" ? "text-muted-foreground" : "text-foreground"
              )}
            >
              {value}
            </p>
          </li>
        ))}
      </ul>

      {link && (
        <p className="text-sm text-muted-foreground">
          {profile.backgroundOnFile
            ? "Something changed? "
            : "Your health background is not filled in yet. It lets George read your results in context. "}
          <Link
            href={`${MEMBER_ROUTES.settings}?tab=health`}
            className="inline-flex min-h-10 items-center font-medium text-foreground underline underline-offset-4"
          >
            {profile.backgroundOnFile ? "Update your health background" : "Fill in your health background"}
          </Link>
        </p>
      )}
    </section>
  );
}

/* ---------- Records ---------- */

function RecordsSection({ facts, link }: { facts: WholeHealthFacts; link: boolean }) {
  return (
    <section id="wh-records" className={SECTION} aria-labelledby="wh-records-title">
      <div>
        <h2 id="wh-records-title" className="font-serif text-xl text-foreground sm:text-2xl">
          What this report is built from
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          The newest of each kind of result on your file. They were taken on different days, so each number in this
          report carries its own date.
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {facts.sources.map((source) => (
          <li key={source.kind} className={cn(CARD, "flex items-start justify-between gap-3 p-4")}>
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">{source.label}</p>
              {source.onFile ? (
                <>
                  <p className="mt-1 text-sm text-foreground">{dayKeyLabel(source.latestDate)}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {plural(source.readings, "result")} in this report
                    {source.count > 1 ? ` · ${source.count} on file since ${dayKeyLabel(source.earliestDate)}` : ""}
                  </p>
                </>
              ) : (
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                  <CircleDashed className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  Not on file
                </p>
              )}
            </div>
            {link && source.onFile && (
              <Link
                href={SOURCE_HREF[source.kind]}
                className="inline-flex h-10 shrink-0 items-center gap-1 rounded-full border border-border px-3 text-sm text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`Open ${inSentence(source.label)}`}
              >
                Open
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Health areas ---------- */

function pillarResultCount(pillar: WholeHealthPillar): number {
  return new Set(pillar.groups.flatMap((group) => group.metricIds)).size;
}

function pillarTabNote(pillar: WholeHealthPillar): string {
  const total = pillarResultCount(pillar);
  if (total === 0) return "Nothing on file yet";
  if (pillar.id !== "cancer" && pillar.counts.outOfRange > 0) {
    return `${plural(total, "result")} · ${pillar.counts.outOfRange} out of range`;
  }
  return plural(total, "result");
}

function GroupBody({
  facts,
  group,
  link,
}: {
  facts: WholeHealthFacts;
  group: WholeHealthGroup;
  link: boolean;
}) {
  const metrics = metricsOf(facts, group.metricIds);
  const source = facts.sources.find((entry) => entry.kind === group.source);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{group.about}</p>
      {metrics.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {metrics.map((metric) => (
            <li key={metric.id} className="flex min-w-0">
              <MetricCard metric={metric} link={link} className="w-full" />
            </li>
          ))}
        </ul>
      ) : (
        <p className={cn(CARD, "flex items-center gap-2 p-4 text-sm text-muted-foreground")}>
          <CircleDashed className="h-4 w-4 shrink-0" aria-hidden />
          {source?.onFile
            ? `Your ${inSentence(source.label)} did not include these measures.`
            : `No ${group.source === "blood" ? "blood test" : inSentence(source?.label ?? "result")} on file yet.`}
        </p>
      )}
      {group.notTested.length > 0 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">Not tested on your latest blood test: </span>
          {group.notTested.join(", ")}.
        </p>
      )}
      {group.source !== "blood" && metrics.length > 0 && (
        <p className="text-xs text-muted-foreground">
          These numbers are shown as your {group.source === "dexa" ? "scan" : "testing"} provider&apos;s report printed
          them. Percentiles and labels are the provider&apos;s, not Sanative&apos;s assessment.
        </p>
      )}
    </div>
  );
}

function PillarPanel({
  facts,
  pillar,
  narrative,
  link,
}: {
  facts: WholeHealthFacts;
  pillar: WholeHealthPillar;
  narrative: MemberNarrative | null;
  link: boolean;
}) {
  const [view, setView] = useState<string>("summary");
  const active = view === "summary" || pillar.groups.some((group) => group.id === view) ? view : "summary";
  const group = pillar.groups.find((entry) => entry.id === active) ?? null;
  const george = narrative?.pillars.find((entry) => entry.pillar === pillar.id) ?? null;
  const focus = metricsOf(facts, pillar.focus);
  const background = pillar.id === "cancer" ? facts.profile.familyHistory : null;
  const { counts } = pillar;

  return (
    <div className="min-w-0 space-y-5">
      <div>
        <h3 className="font-serif text-xl text-foreground">{pillar.label}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{pillar.about}</p>
      </div>

      {pillar.caution && (
        <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/50 p-3 text-sm leading-relaxed text-foreground">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {pillar.caution}
        </p>
      )}

      <div
        className={CHIP_ROW}
        role="group"
        aria-label={`${pillar.label}: choose what to show`}
      >
        {[{ id: "summary", label: "Summary", count: null as number | null }, ...pillar.groups.map((entry) => ({ id: entry.id, label: entry.label, count: entry.metricIds.length }))].map(
          (chip) => (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active === chip.id}
              onClick={() => setView(chip.id)}
              className={cn(
                "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                active === chip.id
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card text-foreground hover:bg-muted",
                chip.count === 0 && active !== chip.id && "text-muted-foreground"
              )}
            >
              {chip.label}
              {chip.count !== null && <span className="text-xs tabular-nums opacity-70">{chip.count}</span>}
            </button>
          )
        )}
      </div>

      {group ? (
        <GroupBody facts={facts} group={group} link={link} />
      ) : (
        <div className="space-y-5">
          {george && (
            <div className={cn(GEORGE, "p-4 sm:p-5")}>
              <GeorgeLabel />
              <p className="mt-2 text-sm leading-relaxed">{george.summary}</p>
              {(george.working.length > 0 || george.watch.length > 0) && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {george.working.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold">What is working</p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-relaxed">
                        {george.working.map((entry) => (
                          <li key={entry}>{entry}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {george.watch.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold">What to watch</p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-relaxed">
                        {george.watch.map((entry) => (
                          <li key={entry}>{entry}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
              <Cited facts={facts} ids={george.metricIds} link={link} />
            </div>
          )}

          {counts.tested > 0 && pillar.id !== "cancer" && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
              <span>{plural(counts.tested, "blood marker")} in this area:</span>
              {counts.outOfRange > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-medium tabular-nums text-foreground">{counts.outOfRange}</span>
                  <StatusBadge status="out_of_range" />
                </span>
              )}
              {counts.suboptimal > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-medium tabular-nums text-foreground">{counts.suboptimal}</span>
                  <StatusBadge status="suboptimal" />
                </span>
              )}
              {counts.optimal > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-medium tabular-nums text-foreground">{counts.optimal}</span>
                  <StatusBadge status="optimal" />
                </span>
              )}
            </p>
          )}

          {background && (
            <div className={cn(CARD, "p-4")}>
              <p className={EYEBROW}>Family history, from your health background</p>
              <p
                className={cn(
                  "mt-1.5 break-words text-sm",
                  background.answer === "unanswered" ? "text-muted-foreground" : "text-foreground"
                )}
              >
                {answerText(background, "None reported")}
              </p>
            </div>
          )}

          {focus.length > 0 ? (
            <div className="space-y-3">
              <p className={EYEBROW}>Start here</p>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {focus.map((metric) => (
                  <li key={metric.id} className="flex min-w-0">
                    <MetricCard metric={metric} link={link} className="w-full" />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            pillarResultCount(pillar) === 0 && (
              <p className={cn(CARD, "flex items-center gap-2 p-4 text-sm text-muted-foreground")}>
                <CircleDashed className="h-4 w-4 shrink-0" aria-hidden />
                There are no results on file for this area yet.
              </p>
            )
          )}

          {pillar.missing.length > 0 && (
            <div className="rounded-xl border border-dashed border-border p-4">
              <p className={EYEBROW}>Not on file for this area</p>
              <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                {pillar.missing.map((entry) => (
                  <li key={entry} className="flex items-start gap-2">
                    <CircleDashed className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    {entry}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function AreasSection({
  facts,
  narrative,
  link,
}: {
  facts: WholeHealthFacts;
  narrative: MemberNarrative | null;
  link: boolean;
}) {
  const [selected, setSelected] = useState<PillarId>(() => {
    const first = facts.pillars.find((pillar) => pillarResultCount(pillar) > 0);
    return (first ?? facts.pillars[0]).id;
  });
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const baseId = useId();
  const pillar = facts.pillars.find((entry) => entry.id === selected) ?? facts.pillars[0];

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = facts.pillars.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = index === last ? 0 : index + 1;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = index === 0 ? last : index - 1;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    setSelected(facts.pillars[next].id);
    tabs.current[next]?.focus();
    // On a phone the row scrolls sideways, so bring the chosen area into view.
    tabs.current[next]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  return (
    <section id="wh-areas" className={SECTION} aria-labelledby="wh-areas-title">
      <div>
        <h2 id="wh-areas-title" className="font-serif text-xl text-foreground sm:text-2xl">
          Your health areas
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Six areas, each bringing together every result that bears on it. A result can sit in more than one.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6">
        <div
          role="tablist"
          aria-label="Health areas"
          aria-orientation="horizontal"
          className={cn(CHIP_ROW, "lg:mx-0 lg:flex-col lg:flex-nowrap lg:px-0 lg:pb-0")}
        >
          {facts.pillars.map((entry, index) => {
            const Icon = PILLAR_ICON[entry.id];
            const isActive = entry.id === pillar.id;
            return (
              <button
                key={entry.id}
                ref={(node) => {
                  tabs.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`${baseId}-tab-${entry.id}`}
                aria-selected={isActive}
                aria-controls={`${baseId}-panel`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setSelected(entry.id)}
                onKeyDown={(event) => onKeyDown(event, index)}
                className={cn(
                  "flex min-h-[3.25rem] shrink-0 items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none lg:w-full",
                  isActive ? "border-foreground bg-card shadow-sm" : "border-border bg-card/60 hover:bg-card"
                )}
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                    isActive ? "bg-foreground text-background" : "bg-muted text-muted-foreground"
                  )}
                  aria-hidden
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0">
                  <span className="block whitespace-nowrap text-sm font-medium text-foreground">{entry.label}</span>
                  <span className="block whitespace-nowrap text-xs text-muted-foreground">{pillarTabNote(entry)}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`${baseId}-panel`}
          aria-labelledby={`${baseId}-tab-${pillar.id}`}
          tabIndex={0}
          className="min-w-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {/* Keyed, so each area opens on its own summary. */}
          <PillarPanel key={pillar.id} facts={facts} pillar={pillar} narrative={narrative} link={link} />
        </div>
      </div>
    </section>
  );
}

/* ---------- George's sections ---------- */

function OverviewSection({
  facts,
  narrative,
  reviewedLine,
  link,
}: {
  facts: WholeHealthFacts;
  narrative: MemberNarrative;
  reviewedLine: string | null;
  link: boolean;
}) {
  return (
    <section id="wh-overview" className={SECTION} aria-labelledby="wh-overview-title">
      <div className={cn(GEORGE, "p-5 sm:p-7")}>
        <GeorgeLabel>George&apos;s overview</GeorgeLabel>
        <h2 id="wh-overview-title" className="mt-3 font-serif text-2xl leading-snug sm:text-3xl">
          {narrative.headline}
        </h2>
        <div className="mt-4 max-w-3xl space-y-3 text-[15px] leading-relaxed">
          {narrative.overview.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
        {reviewedLine && (
          <p className="mt-5 flex items-center gap-1.5 text-xs font-medium text-[#3a4c2c]">
            <CalendarCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {reviewedLine}
          </p>
        )}
      </div>

      {(narrative.priorities.length > 0 || narrative.strengths.length > 0) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {narrative.priorities.length > 0 && (
            <div className={cn(CARD, "p-5 sm:p-6")}>
              <h3 className="flex items-center gap-2 text-base font-medium text-foreground">
                <ListChecks className="h-4 w-4 shrink-0" aria-hidden />
                What matters most
              </h3>
              <ol className="mt-4 space-y-5">
                {narrative.priorities.map((entry, index) => (
                  <li key={entry.title} className="flex gap-3">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background"
                      aria-hidden
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{entry.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{pillarLabel(entry.pillar)}</p>
                      <p className="mt-1.5 text-sm leading-relaxed text-foreground">{entry.detail}</p>
                      <Cited facts={facts} ids={entry.metricIds} link={link} />
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {narrative.strengths.length > 0 && (
            <div className={cn(CARD, "p-5 sm:p-6")}>
              <h3 className="flex items-center gap-2 text-base font-medium text-foreground">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
                What is going well
              </h3>
              <ul className="mt-4 space-y-5">
                {narrative.strengths.map((entry) => (
                  <li key={entry.title} className="min-w-0">
                    <p className="text-sm font-medium text-foreground">{entry.title}</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-foreground">{entry.detail}</p>
                    <Cited facts={facts} ids={entry.metricIds} link={link} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ConnectionsSection({
  facts,
  narrative,
  link,
}: {
  facts: WholeHealthFacts;
  narrative: MemberNarrative;
  link: boolean;
}) {
  if (narrative.connections.length === 0) return null;
  return (
    <section id="wh-connections" className={SECTION} aria-labelledby="wh-connections-title">
      <div>
        <h2 id="wh-connections-title" className="font-serif text-xl text-foreground sm:text-2xl">
          How it connects
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Where results from different areas point the same way. This is George&apos;s reading, reviewed by your
          practitioner.
        </p>
      </div>
      <ul className="grid gap-4 lg:grid-cols-2">
        {narrative.connections.map((entry) => (
          <li key={entry.title} className={cn(CARD, "min-w-0 p-5")}>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {entry.pillars.map((id) => pillarLabel(id)).join(" + ")}
            </p>
            <h3 className="mt-2 text-base font-medium text-foreground">{entry.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-foreground">{entry.detail}</p>
            <Cited facts={facts} ids={entry.metricIds} link={link} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function NextStepsSection({
  facts,
  narrative,
  link,
}: {
  facts: WholeHealthFacts;
  narrative: MemberNarrative;
  link: boolean;
}) {
  if (narrative.nextSteps.length === 0 && narrative.questions.length === 0) return null;
  return (
    <section id="wh-next" className={SECTION} aria-labelledby="wh-next-title">
      <div>
        <h2 id="wh-next-title" className="font-serif text-xl text-foreground sm:text-2xl">
          Next steps
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          General suggestions that follow from your results. Any change to a medicine or treatment is for you and your
          practitioner to decide together.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {STEP_ORDER.map((kind) => {
          const steps = narrative.nextSteps.filter((entry) => entry.kind === kind);
          if (steps.length === 0) return null;
          const { label, icon: Icon } = STEP_KIND[kind];
          return (
            <div key={kind} className={cn(CARD, "p-5")}>
              <h3 className="flex items-center gap-2 text-base font-medium text-foreground">
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                {label}
              </h3>
              <ul className="mt-4 space-y-5">
                {steps.map((entry) => (
                  <li key={entry.action} className="min-w-0">
                    <p className="text-sm font-medium text-foreground">{entry.action}</p>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{entry.why}</p>
                    <Cited facts={facts} ids={entry.metricIds} link={link} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {narrative.questions.length > 0 && (
          <div className={cn(CARD, "p-5")}>
            <h3 className="flex items-center gap-2 text-base font-medium text-foreground">
              <ClipboardList className="h-4 w-4 shrink-0" aria-hidden />
              Questions to bring to your practitioner
            </h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-foreground">
              {narrative.questions.map((entry) => (
                <li key={entry}>{entry}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

function LimitsSection({ facts, narrative }: { facts: WholeHealthFacts; narrative: MemberNarrative | null }) {
  const fixed = useMemo(() => {
    const list = [
      "It covers the newest of each result on your file. Each number shows the day it was taken.",
      "Blood markers are compared with the ranges Sanative uses. Scan and fitness numbers are shown as their own reports printed them, without a Sanative grade.",
      "It cannot see anything that is not on your file, such as symptoms, blood pressure or tests done elsewhere.",
    ];
    if (facts.profile.sex === null) {
      list.push("Your sex is not on your profile, so blood markers were compared with the ranges for males.");
    }
    return list;
  }, [facts.profile.sex]);
  const gaps = narrative?.gaps ?? [];
  const extra = (narrative?.limitations ?? []).filter((entry) => !fixed.includes(entry));

  return (
    <section id="wh-limits" className={SECTION} aria-labelledby="wh-limits-title">
      <h2 id="wh-limits-title" className="font-serif text-xl text-foreground sm:text-2xl">
        What this report can and cannot tell you
      </h2>
      <div className={cn("grid gap-4", gaps.length > 0 && "lg:grid-cols-2")}>
        <div className={cn(CARD, "p-5")}>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
            {[...fixed, ...extra].map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
          <p className="mt-4 border-t border-border pt-4 text-sm text-foreground">{WHOLE_HEALTH_NOTICE}</p>
        </div>
        {gaps.length > 0 && (
          <div className={cn(CARD, "p-5")}>
            <h3 className="text-base font-medium text-foreground">What would fill in the picture</h3>
            <ul className="mt-3 space-y-4">
              {gaps.map((entry) => (
                <li key={entry.title}>
                  <p className="text-sm font-medium text-foreground">{entry.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{entry.detail}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- The report ---------- */

/**
 * The Whole health report. The facts are always shown. George's writing appears in its
 * places only when a narrative is passed, which happens once a practitioner has released it.
 */
export function WholeHealthReportView({
  facts,
  narrative,
  status,
  reviewedLine = null,
  link = true,
}: WholeHealthReportViewProps) {
  const jumps: Array<[string, string]> = [
    ...(narrative ? ([["#wh-overview", "Overview"]] as Array<[string, string]>) : []),
    ["#wh-areas", "Health areas"],
    ...(narrative && narrative.connections.length > 0
      ? ([["#wh-connections", "How it connects"]] as Array<[string, string]>)
      : []),
    ...(narrative && (narrative.nextSteps.length > 0 || narrative.questions.length > 0)
      ? ([["#wh-next", "Next steps"]] as Array<[string, string]>)
      : []),
    ["#wh-profile", "Profile"],
    ["#wh-records", "Sources"],
  ];

  return (
    <article className="space-y-8 sm:space-y-10">
      {status}

      <nav aria-label="In this report" className={CHIP_ROW}>
        {jumps.map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border border-border bg-card px-3.5 text-sm text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {label}
          </a>
        ))}
      </nav>

      {narrative && <OverviewSection facts={facts} narrative={narrative} reviewedLine={reviewedLine} link={link} />}
      <AreasSection facts={facts} narrative={narrative} link={link} />
      {narrative && <ConnectionsSection facts={facts} narrative={narrative} link={link} />}
      {narrative && <NextStepsSection facts={facts} narrative={narrative} link={link} />}
      <ProfileSection facts={facts} link={link} />
      <RecordsSection facts={facts} link={link} />
      <LimitsSection facts={facts} narrative={narrative} />
    </article>
  );
}
