"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { Vo2BookingCalendar } from "@/components/portal/vo2/Vo2BookingCalendar";
import { VO2_EXPECT, VO2_PREPARE } from "@/lib/vo2/prepare-copy";
import type { Vo2Slot } from "@/lib/vo2/availability-types";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { SANATIVE_LEGAL } from "@/lib/legal/constants";
import { isVisitStillCurrent } from "@/lib/appointments/visit-window";
import { cn } from "@/lib/utils";

function formatWhen(iso: string, timezone?: string | null) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: "—", range: "", zone: "" };
  const zone = timezone?.trim() || "Australia/Sydney";
  const day = new Intl.DateTimeFormat("en-AU", {
    timeZone: zone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
  const time = new Intl.DateTimeFormat("en-AU", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
  const zoneShort =
    new Intl.DateTimeFormat("en-AU", { timeZone: zone, timeZoneName: "short" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  return { day, range: time, zone: zoneShort };
}

function buildCalendarFile(status: Vo2FulfilmentStatus) {
  const appt = status.appointment;
  if (!appt) return null;
  const start = new Date(appt.scheduledAt);
  const end = new Date(start.getTime() + appt.durationMinutes * 60_000);
  const stamp = (d: Date) =>
    d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sanative//VO2//EN",
    "BEGIN:VEVENT",
    `UID:vo2-${appt.id}@sanative.com.au`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${status.title}`,
    appt.location ? `LOCATION:${appt.location.replace(/\n/g, " ")}` : null,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.join("\r\n");
}

const cardShadow = "shadow-[0_18px_40px_-24px_rgba(26,26,26,0.55)]";

/** Member VO2 book / appointment screen — Sanative overview card language. */
export function Vo2BookView() {
  const searchParams = useSearchParams();
  const appointmentId = searchParams.get("appointmentId")?.trim() || null;
  const fulfilmentUrl = appointmentId
    ? `/api/portal/vo2/fulfilment?appointmentId=${encodeURIComponent(appointmentId)}`
    : "/api/portal/vo2/fulfilment";
  const { data, isLoading, error, refetch } = useApi<{ status: Vo2FulfilmentStatus }>(fulfilmentUrl);
  const [saving, setSaving] = useState(false);
  const [showBooking, setShowBooking] = useState(false);

  const status = data?.status ?? null;
  const assessmentCompleted = Boolean(status?.assessmentCompleted);
  const reportReady = Boolean(status?.reportReady);
  const openBooked =
    Boolean(status?.appointment) &&
    (status?.appointment?.status === "SCHEDULED" || status?.appointment?.status === "CONFIRMED");
  const visitStillCurrent = Boolean(
    status?.appointment &&
      isVisitStillCurrent(status.appointment.scheduledAt, status.appointment.durationMinutes)
  );
  const awaitingAttendance = openBooked && !visitStillCurrent;
  const when = useMemo(
    () => (status?.appointment ? formatWhen(status.appointment.scheduledAt) : null),
    [status?.appointment]
  );

  async function bookSlot(slot: Vo2Slot, location: string) {
    if (saving) return;
    const rescheduling = openBooked;
    setSaving(true);
    try {
      const response = await fetch("/api/portal/vo2/fulfilment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduledAt: slot.startTime,
          durationMinutes: slot.durationMinutes,
          doctorId: slot.doctorIds[0] ?? null,
          location,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          body?.error || (rescheduling ? "Could not reschedule your appointment" : "Could not book your appointment")
        );
      }
      toast.success(rescheduling ? "Assessment rescheduled" : "Assessment booked");
      setShowBooking(false);
      await refetch();
    } catch (cause) {
      toast.error(
        cause instanceof Error
          ? cause.message
          : rescheduling
            ? "Could not reschedule your appointment"
            : "Could not book your appointment"
      );
    } finally {
      setSaving(false);
    }
  }

  function addToCalendar() {
    if (!status?.appointment) return;
    const ics = buildCalendarFile(status);
    if (!ics) {
      toast.error("Could not create a calendar file");
      return;
    }
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "sanative-vo2.ics";
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success("Calendar file downloaded");
  }

  if (isLoading && !status) return <ListPageSkeleton label="Loading your assessment booking" />;

  if (error || !status) {
    return (
      <div className="space-y-6">
        <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">
          VO2 Max & Physical Assessment
        </h1>
        <PortalErrorState title="We could not load your assessment booking" onRetry={refetch} />
      </div>
    );
  }

  if (!status.purchased) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-start gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-[20px] bg-gradient-to-br from-[#5c7a52] to-[#2c3628] text-[#f8f4ec] shadow-[0_12px_28px_-20px_rgba(26,26,26,0.55)]">
            <Activity className="h-7 w-7" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">
              VO2 Max & Physical Assessment
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-[#5c7a52] sm:text-base">
              Book your 90-minute assessment at a clinic near you.
            </p>
          </div>
        </div>
        <section
          className={cn(
            "rounded-[28px] border border-[#e6ebe3] border-t-[3px] border-t-[#e10600] bg-gradient-to-br from-[#fff8f6] via-[#f8f4ec] to-[#f4e8e6] p-6 text-[#34412f] sm:p-8",
            cardShadow
          )}
        >
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-[#e10600]/10 px-3 py-1 text-xs font-medium text-[#34412f]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#e10600]" aria-hidden />
            Pending action
          </span>
          <h2 className="mt-4 font-serif text-2xl leading-tight tracking-tight sm:text-3xl">
            No VO2 purchase yet
          </h2>
          <p className="mt-3 max-w-xl text-sm text-[#5c7a52]">
            Once you buy a VO2 Max & Physical Assessment, a Book card appears on Health Journey and George will remind you here.
          </p>
          <Button asChild className="mt-6 rounded-full bg-[#34412f] text-[#f8f4ec] hover:bg-[#2c3628]">
            <Link href={`${MEMBER_ROUTES.services}/vo2-max`}>View VO2 Max & Physical Assessment</Link>
          </Button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-[20px] bg-gradient-to-br from-[#5c7a52] to-[#2c3628] text-[#f8f4ec] shadow-[0_12px_28px_-20px_rgba(26,26,26,0.55)]">
          <Activity className="h-7 w-7" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">
            {status.title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#5c7a52] sm:text-base">
            {reportReady
              ? "Your assessment report is ready. Open it anytime from Insights."
              : assessmentCompleted
                ? "Your assessment is complete. Your report is in review."
                : awaitingAttendance
                  ? "Your assessment time has passed. Your care team will update this record once attendance is marked."
                  : "Book your 90-minute assessment at a clinic near you."}
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="space-y-5">
          {showBooking && !assessmentCompleted && !reportReady ? (
            <section
              className={cn(
                "rounded-[28px] border border-[#e6ebe3] bg-[#f8f4ec] p-5 sm:p-6",
                cardShadow
              )}
            >
              <Vo2BookingCalendar
                saving={saving}
                confirmLabel={openBooked ? "Reschedule appointment" : "Book your appointment"}
                onBook={bookSlot}
                onBack={() => setShowBooking(false)}
              />
            </section>
          ) : reportReady ? (
            <section
              className={cn(
                "rounded-[28px] border border-[#e6ebe3] border-t-[3px] border-t-[#5c7a52] bg-gradient-to-br from-[#f4f7f2] via-[#f8f4ec] to-[#eef3ea] p-5 text-[#34412f] sm:p-6",
                cardShadow
              )}
            >
              <span className="inline-flex w-fit rounded-full bg-[#5c7a52]/15 px-3 py-1 text-xs font-medium text-[#34412f]">
                Report ready
              </span>
              <h2 className="mt-3 font-serif text-2xl leading-tight tracking-tight">
                Your VO2 Max report is ready.
              </h2>
              <p className="mt-3 text-sm text-[#5c7a52]">
                {when
                  ? `Your assessment on ${when.day} is complete and the report is on your file.`
                  : "Your care team has uploaded your VO2 results."}
              </p>
              <Button asChild className="mt-5 rounded-full bg-[#34412f] text-[#f8f4ec] hover:bg-[#2c3628]">
                <Link href={status.reportHref}>Open VO2 report</Link>
              </Button>
            </section>
          ) : assessmentCompleted && status.appointment && when ? (
            <section
              className={cn(
                "rounded-[28px] border border-[#e6ebe3] border-t-[3px] border-t-[#5c7a52] bg-gradient-to-br from-[#f4f7f2] via-[#f8f4ec] to-[#eef3ea] p-5 text-[#34412f] sm:p-6",
                cardShadow
              )}
            >
              <span className="inline-flex w-fit rounded-full bg-[#5c7a52]/15 px-3 py-1 text-xs font-medium text-[#34412f]">
                Report in review
              </span>
              <h2 className="mt-3 font-serif text-2xl leading-tight tracking-tight">
                Your assessment on {when.day} is complete.
              </h2>
              <p className="mt-3 text-sm text-[#5c7a52]">
                Your report is in review. Your care team will upload it when it is ready.
              </p>
            </section>
          ) : awaitingAttendance && status.appointment && when ? (
            <section
              className={cn(
                "rounded-[28px] border border-[#e6ebe3] border-t-[3px] border-t-[#5c7a52] bg-gradient-to-br from-[#f4f7f2] via-[#f8f4ec] to-[#eef3ea] p-5 text-[#34412f] sm:p-6",
                cardShadow
              )}
            >
              <span className="inline-flex w-fit rounded-full bg-[#5c7a52]/15 px-3 py-1 text-xs font-medium text-[#34412f]">
                Waiting for clinic
              </span>
              <h2 className="mt-3 font-serif text-2xl leading-tight tracking-tight">
                Your assessment on {when.day} is waiting for the clinic to update.
              </h2>
              <p className="mt-3 text-sm text-[#5c7a52]">
                Your care team will update this record once attendance is marked. Message them if you need to rebook.
              </p>
              <Button asChild className="mt-5 rounded-full bg-[#34412f] text-[#f8f4ec] hover:bg-[#2c3628]">
                <Link href={MEMBER_ROUTES.careTeam}>Message care team</Link>
              </Button>
            </section>
          ) : openBooked && status.appointment && when ? (
            <section
              className={cn(
                "rounded-[28px] border border-[#e6ebe3] border-t-[3px] border-t-[#5c7a52] bg-gradient-to-br from-[#f4f7f2] via-[#f8f4ec] to-[#eef3ea] p-5 text-[#34412f] sm:p-6",
                cardShadow
              )}
            >
              <span className="inline-flex w-fit rounded-full bg-[#5c7a52]/15 px-3 py-1 text-xs font-medium text-[#34412f]">
                Booked
              </span>
              <h2 className="mt-3 font-serif text-2xl leading-tight tracking-tight">
                Your assessment is booked for {when.day}.
              </h2>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  className="rounded-full px-3 text-sm text-[#5c7a52] hover:bg-[#e6ebe3] hover:text-[#34412f]"
                  onClick={() => setShowBooking(true)}
                >
                  Reschedule
                </Button>
                <Button
                  type="button"
                  className="ml-auto rounded-full bg-[#34412f] text-[#f8f4ec] hover:bg-[#2c3628]"
                  onClick={addToCalendar}
                >
                  <CalendarPlus className="mr-2 h-4 w-4" aria-hidden />
                  Add to calendar
                </Button>
              </div>
            </section>
          ) : (
            <section
              className={cn(
                "rounded-[28px] border border-[#e6ebe3] border-t-[3px] border-t-[#e10600] bg-gradient-to-br from-[#fff8f6] via-[#f8f4ec] to-[#f4e8e6] p-5 text-[#34412f] sm:p-6",
                cardShadow
              )}
            >
              <span className="inline-flex w-fit items-center gap-2 rounded-full bg-[#e10600]/10 px-3 py-1 text-xs font-medium text-[#34412f]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#e10600]" aria-hidden />
                Pending action
              </span>
              <h2 className="mt-3 font-serif text-2xl leading-tight tracking-tight">
                Book your appointment
              </h2>
              <p className="mt-3 text-sm text-[#5c7a52]">
                Choose a clinic time for your 90-minute VO2 Max & Physical Assessment.
              </p>
              <Button
                type="button"
                className="mt-5 w-full rounded-full bg-[#34412f] text-[#f8f4ec] hover:bg-[#2c3628] sm:w-auto"
                onClick={() => setShowBooking(true)}
              >
                Book your appointment
              </Button>
            </section>
          )}

          <div className="space-y-5">
            {(openBooked || assessmentCompleted || reportReady) && status.appointment && when ? (
              <dl
                className={cn(
                  "divide-y divide-[#e6ebe3] rounded-[28px] border border-[#e6ebe3] bg-white text-sm",
                  cardShadow
                )}
              >
                <DetailRow
                  icon={CalendarDays}
                  label="Date & time"
                  value={`${when.day}${when.range ? `, ${when.range}` : ""}${when.zone ? ` ${when.zone}` : ""}`}
                />
                <DetailRow
                  icon={Clock3}
                  label="Duration"
                  value={`${status.appointment.durationMinutes} minutes`}
                />
                {status.appointment.location ? (
                  <DetailRow icon={Activity} label="Clinic" value={status.appointment.location} />
                ) : null}
              </dl>
            ) : null}

            <section
              className={cn("rounded-[28px] border border-[#e6ebe3] bg-white p-5 sm:p-6", cardShadow)}
            >
              <h3 className="font-serif text-2xl tracking-tight text-[#34412f]">How to prepare</h3>
              <p className="mt-3 text-sm font-medium text-[#2c3628]">{VO2_PREPARE.arrival}</p>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-[#34412f]">
                {VO2_PREPARE.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p className="mt-4 rounded-2xl border border-[#e6ebe3] bg-[#f4f7f2] px-4 py-3 text-sm text-[#5c7a52]">
                {VO2_PREPARE.medicalNotice}
              </p>
            </section>

            <section
              className={cn("rounded-[28px] border border-[#e6ebe3] bg-white p-5 sm:p-6", cardShadow)}
            >
              <h3 className="font-serif text-2xl tracking-tight text-[#34412f]">What to expect</h3>
              <p className="mt-3 text-sm text-[#5c7a52]">{VO2_EXPECT.summary}</p>
              <p className="mt-2 text-sm text-[#5c7a52]">{VO2_EXPECT.procedure}</p>
            </section>
          </div>

          <aside className="flex gap-3 rounded-[28px] border border-[#e6ebe3] bg-[#f4f7f2] px-4 py-3.5">
            <Activity className="mt-0.5 h-4 w-4 shrink-0 text-[#5c7a52]" aria-hidden />
            <div className="text-sm text-[#5c7a52]">
              <p className="font-medium text-[#34412f]">Questions about your appointment?</p>
              <p>
                Contact our care team at{" "}
                <a
                  className="font-medium text-[#2c3628] underline underline-offset-2"
                  href={`mailto:${SANATIVE_LEGAL.supportEmail}`}
                >
                  {SANATIVE_LEGAL.supportEmail}
                </a>
                .
              </p>
            </div>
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
            <ProgressStep
              active={!assessmentCompleted && !reportReady}
              done={assessmentCompleted || reportReady}
              title={openBooked || assessmentCompleted || reportReady ? "Assessment booked" : "Book your assessment"}
              detail={
                (openBooked || assessmentCompleted || reportReady) && when ? when.day : "Choose a time"
              }
            />
            <ProgressStep
              done={assessmentCompleted || reportReady}
              title="Assessment done"
              detail={assessmentCompleted || reportReady ? "Attendance confirmed" : undefined}
              muted={!assessmentCompleted && !reportReady}
            />
            <ProgressStep
              active={assessmentCompleted && !reportReady}
              done={reportReady}
              title="Report in review"
              detail={
                reportReady
                  ? "Report uploaded"
                  : assessmentCompleted
                    ? "Waiting for your report"
                    : undefined
              }
              muted={!assessmentCompleted && !reportReady}
            />
            <ProgressStep
              active={reportReady}
              done={reportReady}
              title="Report ready"
              detail={reportReady ? "Ready to view" : undefined}
              muted={!reportReady}
            />
          </ol>
        </aside>
      </div>
    </div>
  );
}

function DetailRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof CalendarDays;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#5c7a52]" aria-hidden />
      <div className="min-w-0">
        <dt className="text-xs text-[#7e9a72]">{label}</dt>
        <dd className="font-medium text-[#34412f]">{value}</dd>
      </div>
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
          className={cn(
            "mt-1 h-full w-0.5 rounded-full",
            active ? "bg-[#5c7a52]" : "bg-[#cdd8c6]"
          )}
          aria-hidden
        />
      </span>
      <div className="min-w-0 rounded-2xl border border-[#e6ebe3] bg-white/80 px-3 py-2.5">
        <p className={cn("text-sm font-medium", muted ? "text-[#7e9a72]" : "text-[#34412f]")}>
          {title}
        </p>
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
