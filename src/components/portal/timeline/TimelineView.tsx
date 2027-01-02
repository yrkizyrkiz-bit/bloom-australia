"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, CalendarPlus, ChevronRight, History } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useApi } from "@/hooks/useApi";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { usePortalContext } from "@/hooks/usePortalContext";
import { hasPortalFeature } from "@/components/portal/ProgramFeatureGate";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { useQueryDrawer } from "@/components/portal/common/useQueryDrawer";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { downloadTextFile } from "@/lib/portal/download";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import {
  buildCalendarFile,
  calendarFileName,
  canAddToCalendar,
  EVENT_PARAM,
  flattenTimeline,
  parseEventParam,
  type MemberTimeline,
  type TimelineEvent,
} from "@/lib/portal/timeline";
import { TIMELINE_KIND_ICON, TIMELINE_STATE_CLASS } from "./timeline-style";
import { JourneyRail } from "@/components/portal/journey/JourneyRail";
import { JourneyOptimisePanel, JourneyPreventPanel } from "@/components/portal/journey/JourneyStagePanels";
import { Collapsible } from "@/components/portal/common/Collapsible";
import { JourneyDoNext } from "@/components/portal/journey/JourneyDoNext";
import { LoopStrip } from "@/components/portal/loop/LoopStrip";
import { actionPlanName, loopStripView } from "@/lib/portal/loop-view";
import type { MemberLoop } from "@/lib/portal/member-loop";
import type { MemberCareJourney } from "@/lib/portal/care-journey";

export type TimelineViewMode = "now" | "past";

const DESCRIPTION = "Your appointments, tests and results in date order.";

/** The member timeline: Now (to book and coming up) or Past (by month). */
export function TimelineView({ view }: { view: TimelineViewMode }) {
  const { data, isLoading, error, refetch } = useApi<{ timeline: MemberTimeline; loop?: MemberLoop | null }>(
    "/api/portal/timeline"
  );
  const loopLayout = useLoopLayout();
  const { data: journeyData, refetch: refetchJourney } = useApi<{ journey: MemberCareJourney | null }>(
    "/api/portal/journey"
  );
  const router = useRouter();
  const { data: portal } = usePortalContext();
  const hasHealth = hasPortalFeature(portal, "biomarkerResults");
  const showLoop = loopLayout && (!portal || hasHealth);
  const loop = showLoop ? (data?.loop ?? null) : null;
  const { openId, open, close } = useQueryDrawer(EVENT_PARAM);

  const timeline = data?.timeline ?? null;
  const events = useMemo(() => (timeline ? flattenTimeline(timeline) : []), [timeline]);
  const openEventId = parseEventParam(openId);
  const openEvent = openEventId ? (events.find((event) => event.id === openEventId) ?? null) : null;

  function openEventOrPage(id: string) {
    const event = events.find((item) => item.id === id);
    if (event?.href && (event.hrefLabel === "Book" || event.hrefLabel === "View")) {
      if (event.hrefNeedsHealth && !hasHealth) {
        open(id);
        return;
      }
      router.push(event.href);
      return;
    }
    open(id);
  }

  if (isLoading && !timeline) return <ListPageSkeleton label="Loading your health journey" />;

  if (error || !timeline) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="Health Journey" description={DESCRIPTION} />
        <PortalErrorState title="We could not load your health journey" onRetry={refetch} />
      </div>
    );
  }

  const nowCount = timeline.counts.action + timeline.counts.upcoming;

  // The dated list of appointments and results. Loop layout: it sits under "Do next", folded on the Now view.
  const datedList = (
    <>
      <nav aria-label="Health Journey" className="border-b border-border">
        <ul className="flex gap-6">
          <TimelineTab href={MEMBER_ROUTES.timeline} active={view === "now"} label="Now" count={nowCount} />
          <TimelineTab
            href={MEMBER_ROUTES.timelinePast}
            active={view === "past"}
            label="Past"
            count={timeline.counts.past}
          />
        </ul>
      </nav>

      {view === "now" ? (
        <NowView timeline={timeline} onOpen={openEventOrPage} />
      ) : (
        <PastView timeline={timeline} onOpen={openEventOrPage} />
      )}

      {timeline.timezonePlace && (nowCount > 0 || timeline.counts.past > 0) && (
        <p className="text-xs text-muted-foreground">
          Times are shown in {timeline.timezonePlace} time.
        </p>
      )}
    </>
  );

  const careRail = journeyData?.journey ? (
    <JourneyRail
      steps={journeyData.journey.steps}
      actionPlanTitle={loop?.planTier ? actionPlanName(loop.planTier) : undefined}
      plain={showLoop}
      showHeading={!showLoop}
      onRescheduled={() => void refetchJourney()}
    />
  ) : null;

  // Loop layout: the approved concept page. Heading, loop strip, "Do next" beside the
  // Optimise panel, the Prevent panel across the page, then the folded sections.
  if (showLoop) {
    const hasBookedVisit = Boolean(journeyData?.journey?.steps.some((step) => step.visit?.bookingId));
    return (
      <div className="space-y-6">
        <header>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
            03 · Optimise <span className="ml-3">04 · Prevent</span>
          </p>
          <h1 className="mt-2 font-serif text-4xl tracking-tight text-foreground sm:text-5xl">Journey</h1>
          <p className="mt-2 text-base text-muted-foreground sm:text-lg">
            What to do, in order, and when we measure again.
          </p>
        </header>

        {loop ? <LoopStrip stages={loopStripView(loop)} /> : null}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <JourneyDoNext />
          <JourneyOptimisePanel />
        </div>

        <JourneyPreventPanel />

        {careRail ? (
          // Open when a visit is booked, so its video link and reschedule control are in view.
          <Collapsible
            title="Your care plan"
            description="The steps your care team has set, in order."
            defaultOpen={hasBookedVisit}
          >
            {careRail}
          </Collapsible>
        ) : null}

        {view === "now" ? (
          <Collapsible title="Appointments and history" description="Every appointment, test and result in date order.">
            {datedList}
          </Collapsible>
        ) : (
          datedList
        )}

        <p>
          <Link
            href={MEMBER_ROUTES.plans}
            className="text-sm font-semibold text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]"
          >
            Open your goals
          </Link>
        </p>

        <EventDrawer event={openEvent} hasHealth={hasHealth} onClose={close} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PortalPageHeader title="Health Journey" description={DESCRIPTION} />

      {careRail}

      {datedList}

      <EventDrawer
        event={openEvent}
        hasHealth={hasHealth}
        onClose={close}
      />
    </div>
  );
}

function TimelineTab({
  href,
  active,
  label,
  count,
}: {
  href: string;
  active: boolean;
  label: string;
  count: number;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "-mb-px inline-flex h-11 items-center gap-2 border-b-2 text-sm outline-none transition-colors",
          "focus-visible:ring-2 focus-visible:ring-ring",
          active
            ? "border-primary font-medium text-foreground"
            : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
        )}
      >
        {label}
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-xs tabular-nums",
            active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
          )}
        >
          {count}
          <span className="sr-only"> {count === 1 ? "item" : "items"}</span>
        </span>
      </Link>
    </li>
  );
}

function NowView({
  timeline,
  onOpen,
}: {
  timeline: MemberTimeline;
  onOpen: (id: string) => void;
}) {
  if (timeline.action.length === 0 && timeline.upcoming.length === 0) {
    return (
      <PortalEmptyState
        icon={CalendarClock}
        title="Nothing booked at the moment"
        message="When a consultation or a test is booked for you, it shows here with the date, time and what to expect."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild className="rounded-full">
              <Link href={MEMBER_ROUTES.services}>See services</Link>
            </Button>
            {timeline.counts.past > 0 && (
              <Button asChild variant="outline" className="rounded-full">
                <Link href={MEMBER_ROUTES.timelinePast}>View past activity</Link>
              </Button>
            )}
          </div>
        }
      />
    );
  }

  return (
    <div className="space-y-8">
      {timeline.action.length > 0 && (
        <EventSection
          title="Needs your attention"
          hint="Things to book or do, and tests waiting on results."
          events={timeline.action}
          onOpen={onOpen}
        />
      )}
      <EventSection
        title="Coming up"
        events={timeline.upcoming}
        onOpen={onOpen}
        emptyText="Nothing else is booked right now."
      />
    </div>
  );
}

function PastView({
  timeline,
  onOpen,
}: {
  timeline: MemberTimeline;
  onOpen: (id: string) => void;
}) {
  if (timeline.past.length === 0) {
    return (
      <PortalEmptyState
        icon={History}
        title="No past activity yet"
        message="Consultations, tests and results appear here once they have happened, grouped by month."
      />
    );
  }

  return (
    <div className="space-y-8">
      {timeline.past.map((month) => (
        <EventSection
          key={month.key}
          title={month.label}
          count={month.events.length}
          events={month.events}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

function EventSection({
  title,
  hint,
  count,
  events,
  onOpen,
  emptyText,
}: {
  title: string;
  hint?: string;
  count?: number;
  events: TimelineEvent[];
  onOpen: (id: string) => void;
  emptyText?: string;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          {title}
          {count !== undefined && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-normal tabular-nums text-muted-foreground">
              {count}
              <span className="sr-only"> {count === 1 ? "item" : "items"}</span>
            </span>
          )}
        </h2>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {events.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-card px-4 py-5 text-sm text-muted-foreground">
          {emptyText}
        </p>
      ) : (
        <ul className="space-y-2">
          {events.map((event) => (
            <li key={event.id}>
              <EventRow event={event} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function whenLabel(event: TimelineEvent): string {
  return event.timeLabel ? `${event.dateLabel}, ${event.timeLabel}` : event.dateLabel;
}

function StateChip({ event, className }: { event: TimelineEvent; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        TIMELINE_STATE_CLASS[event.state],
        className
      )}
    >
      {event.stateLabel}
    </span>
  );
}

function EventRow({ event, onOpen }: { event: TimelineEvent; onOpen: (id: string) => void }) {
  const Icon = TIMELINE_KIND_ICON[event.kind];
  const struck = event.state === "cancelled";
  const bookCta = event.hrefLabel === "Book";
  return (
    <button
      type="button"
      onClick={() => onOpen(event.id)}
      aria-haspopup={bookCta ? undefined : "dialog"}
      className={cn(
        "group flex w-full items-center gap-3 rounded-[20px] border border-border bg-card p-3 text-left outline-none transition-colors sm:gap-4 sm:p-4",
        "shadow-[0_12px_28px_-24px_rgba(26,26,26,0.45)]",
        "hover:border-primary/40 hover:bg-primary/[0.03] focus-visible:ring-2 focus-visible:ring-ring"
      )}
    >
      <span
        className={cn(
          "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-muted-foreground",
          bookCta
            ? "bg-gradient-to-br from-[#e6ebe3] to-[#cdd8c6] text-[#34412f]"
            : "bg-muted"
        )}
      >
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={cn(
              "truncate text-sm font-medium text-foreground sm:text-base",
              struck && "text-muted-foreground line-through"
            )}
          >
            {event.title}
          </span>
          <StateChip event={event} />
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground sm:truncate">
          {event.overdue ? (
            <span className="font-medium text-amber-700">Was due {event.dateLabel}</span>
          ) : bookCta && event.subtitle ? (
            event.subtitle
          ) : (
            <>
              {whenLabel(event)}
              {event.subtitle ? ` · ${event.subtitle}` : ""}
            </>
          )}
        </span>
      </span>
      {bookCta ? (
        <span className="inline-flex h-9 shrink-0 items-center rounded-full bg-foreground px-4 text-sm font-medium text-background">
          Book
        </span>
      ) : (
        <ChevronRight
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
          aria-hidden
        />
      )}
    </button>
  );
}

function EventDrawer({
  event,
  hasHealth,
  onClose,
}: {
  event: TimelineEvent | null;
  hasHealth: boolean;
  onClose: () => void;
}) {
  const Icon = event ? TIMELINE_KIND_ICON[event.kind] : CalendarClock;
  const showLink = Boolean(event?.href && (!event.hrefNeedsHealth || hasHealth));

  const addToCalendar = () => {
    if (!event) return;
    const file = buildCalendarFile(event);
    if (file && downloadTextFile(calendarFileName(event), file, "text/calendar;charset=utf-8")) {
      toast.success("Calendar file downloaded. Open it to add the appointment.");
    } else {
      toast.error("We could not create the calendar file. Please try again.");
    }
  };

  return (
    <Sheet open={Boolean(event)} onOpenChange={(next) => !next && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto border-border bg-card sm:max-w-md">
        {event && (
          <div className="space-y-6">
            <SheetHeader className="space-y-3 pr-6 text-left">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <div className="space-y-1">
                <SheetTitle className="font-serif text-2xl font-normal text-foreground">
                  {event.title}
                </SheetTitle>
                <SheetDescription className="text-sm text-muted-foreground">
                  {event.subtitle ?? "Details of this item on your health journey."}
                </SheetDescription>
              </div>
              <StateChip event={event} className="self-start" />
            </SheetHeader>

            <dl className="divide-y divide-border rounded-xl border border-border text-sm">
              <div className="flex items-start justify-between gap-4 px-4 py-3">
                <dt className="text-muted-foreground">{event.overdue ? "Was due" : "Date"}</dt>
                <dd className="text-right font-medium text-foreground">{event.dateLabel}</dd>
              </div>
              {event.timeLabel && (
                <div className="flex items-start justify-between gap-4 px-4 py-3">
                  <dt className="text-muted-foreground">Time</dt>
                  <dd className="text-right font-medium text-foreground">
                    {event.timeLabel}
                    {event.timeZoneLabel ? ` ${event.timeZoneLabel}` : ""}
                  </dd>
                </div>
              )}
            </dl>

            {event.details.length > 0 && (
              <ul className="space-y-2 text-sm text-muted-foreground">
                {event.details.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}

            {(canAddToCalendar(event) || showLink || event.secondaryHref) && (
              <div className="flex flex-col gap-2">
                {canAddToCalendar(event) && (
                  <Button type="button" className="rounded-full" onClick={addToCalendar}>
                    <CalendarPlus className="mr-2 h-4 w-4" aria-hidden />
                    Add to calendar
                  </Button>
                )}
                {showLink && event.href && (
                  <Button asChild className="rounded-full">
                    <Link href={event.href}>{event.hrefLabel ?? "Open"}</Link>
                  </Button>
                )}
                {event.secondaryHref && (
                  <Button asChild variant="outline" className="rounded-full">
                    <Link href={event.secondaryHref}>{event.secondaryHrefLabel ?? "Open"}</Link>
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
