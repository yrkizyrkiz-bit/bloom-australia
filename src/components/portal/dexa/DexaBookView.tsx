"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  FileText,
  Loader2,
  Scan,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { DexaBookingCalendar } from "@/components/portal/dexa/DexaBookingCalendar";
import { DEXA_EXPECT, DEXA_PREPARE } from "@/lib/dexa/prepare-copy";
import type { DexaSlot } from "@/lib/dexa/availability-types";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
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

function buildCalendarFile(status: DexaFulfilmentStatus) {
  const appt = status.appointment;
  if (!appt) return null;
  const start = new Date(appt.scheduledAt);
  const end = new Date(start.getTime() + appt.durationMinutes * 60_000);
  const stamp = (d: Date) =>
    d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sanative//DEXA//EN",
    "BEGIN:VEVENT",
    `UID:dexa-${appt.id}@sanative.com.au`,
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

/** Member DEXA book / appointment screen — Sanative overview card language. */
export function DexaBookView() {
  const searchParams = useSearchParams();
  const appointmentId = searchParams.get("appointmentId")?.trim() || null;
  const fulfilmentUrl = appointmentId
    ? `/api/portal/dexa/fulfilment?appointmentId=${encodeURIComponent(appointmentId)}`
    : "/api/portal/dexa/fulfilment";
  const { data, isLoading, error, refetch } = useApi<{ status: DexaFulfilmentStatus }>(fulfilmentUrl);
  const [saving, setSaving] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [showBooking, setShowBooking] = useState(false);

  const status = data?.status ?? null;
  const scanCompleted = Boolean(status?.scanCompleted);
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

  async function openReferral() {
    setPdfBusy(true);
    try {
      const response = await fetch("/api/portal/dexa/referral", { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Could not open your referral");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not open your referral");
    } finally {
      setPdfBusy(false);
    }
  }

  async function bookSlot(slot: DexaSlot, location: string) {
    if (saving) return;
    const rescheduling = openBooked;
    setSaving(true);
    try {
      const response = await fetch("/api/portal/dexa/fulfilment", {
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
      toast.success(rescheduling ? "DEXA appointment rescheduled" : "DEXA appointment booked");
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
    anchor.download = "sanative-dexa.ics";
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success("Calendar file downloaded");
  }

  if (isLoading && !status) return <ListPageSkeleton label="Loading your DEXA booking" />;

  if (error || !status) {
    return (
      <div className="space-y-6">
        <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">
          DEXA Body Composition and Bone Mineral Density
        </h1>
        <PortalErrorState title="We could not load your DEXA booking" onRetry={refetch} />
      </div>
    );
  }

  if (!status.purchased) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-start gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-[20px] bg-gradient-to-br from-[#5c7a52] to-[#2c3628] text-[#f8f4ec] shadow-[0_12px_28px_-20px_rgba(26,26,26,0.55)]">
            <Scan className="h-7 w-7" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">
              DEXA Body Composition and Bone Mineral Density
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-[#5c7a52] sm:text-base">
              Book your scan and keep your Sanative referral ready for the clinic.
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
            No DEXA purchase yet
          </h2>
          <p className="mt-3 max-w-xl text-sm text-[#5c7a52]">
            Once you buy a DEXA scan, a Book card appears on Health Journey and George will remind you here.
          </p>
          <Button asChild className="mt-6 rounded-full bg-[#34412f] text-[#f8f4ec] hover:bg-[#2c3628]">
            <Link href={`${MEMBER_ROUTES.services}/dexa-scan`}>View DEXA scan</Link>
          </Button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-[20px] bg-gradient-to-br from-[#5c7a52] to-[#2c3628] text-[#f8f4ec] shadow-[0_12px_28px_-20px_rgba(26,26,26,0.55)]">
          <Scan className="h-7 w-7" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">
            {status.title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#5c7a52] sm:text-base">
            {reportReady
              ? "Your DEXA report is ready. Open it anytime from Insights."
              : scanCompleted
                ? "Your scan is complete. Your report is in review."
                : awaitingAttendance
                  ? "Your scan time has passed. Your care team will update this record once attendance is marked."
                  : "Book your scan and keep your Sanative referral ready for the clinic."}
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="space-y-5">
          {showBooking && !scanCompleted && !reportReady ? (
            <section
              className={cn(
                "rounded-[28px] border border-[#e6ebe3] bg-[#f8f4ec] p-5 sm:p-6",
                cardShadow
              )}
            >
              <DexaBookingCalendar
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
                Your DEXA report is ready.
              </h2>
              <p className="mt-3 text-sm text-[#5c7a52]">
                {when
                  ? `Your scan on ${when.day} is complete and the report is on your file.`
                  : "Your care team has uploaded your DEXA results."}
              </p>
              <Button asChild className="mt-5 rounded-full bg-[#34412f] text-[#f8f4ec] hover:bg-[#2c3628]">
                <Link href={status.reportHref}>Open DEXA report</Link>
              </Button>
              <ReferralRow onView={openReferral} busy={pdfBusy} tone="light" />
            </section>
          ) : scanCompleted && status.appointment && when ? (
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
                Your DEXA scan on {when.day} is complete.
              </h2>
              <p className="mt-3 text-sm text-[#5c7a52]">
                Your report is in review. Your care team will upload it when it is ready. You can still open your referral letter below.
              </p>
              <ReferralRow onView={openReferral} busy={pdfBusy} tone="light" />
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
                Your DEXA scan on {when.day} is waiting for the clinic to update.
              </h2>
              <p className="mt-3 text-sm text-[#5c7a52]">
                Your care team will update this record once attendance is marked. Message them if you need to rebook.
              </p>
              <ReferralRow onView={openReferral} busy={pdfBusy} tone="light" />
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
                Your DEXA scan is booked for {when.day}.
              </h2>
              <ReferralRow onView={openReferral} busy={pdfBusy} tone="light" />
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
              <ReferralRow onView={openReferral} busy={pdfBusy} tone="light" />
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
            {(openBooked || scanCompleted || reportReady) && status.appointment && when ? (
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
              </dl>
            ) : null}

            <section
              className={cn("rounded-[28px] border border-[#e6ebe3] bg-white p-5 sm:p-6", cardShadow)}
            >
              <h3 className="font-serif text-2xl tracking-tight text-[#34412f]">How to prepare</h3>
              <p className="mt-3 text-sm font-medium text-[#2c3628]">{DEXA_PREPARE.arrival}</p>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-[#34412f]">
                {DEXA_PREPARE.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p className="mt-4 rounded-2xl border border-[#e6ebe3] bg-[#f4f7f2] px-4 py-3 text-sm text-[#5c7a52]">
                {DEXA_PREPARE.medicalNotice}
              </p>
            </section>

            <section
              className={cn("rounded-[28px] border border-[#e6ebe3] bg-white p-5 sm:p-6", cardShadow)}
            >
              <h3 className="font-serif text-2xl tracking-tight text-[#34412f]">What to expect</h3>
              <p className="mt-3 text-sm text-[#5c7a52]">{DEXA_EXPECT.summary}</p>
              <p className="mt-2 text-sm text-[#5c7a52]">{DEXA_EXPECT.procedure}</p>
            </section>
          </div>

          <aside className="flex gap-3 rounded-[28px] border border-[#e6ebe3] bg-[#f4f7f2] px-4 py-3.5">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#5c7a52]" aria-hidden />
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
              active={!scanCompleted && !reportReady}
              done={scanCompleted || reportReady}
              title={openBooked || scanCompleted || reportReady ? "Scan booked" : "Book your scan"}
              detail={(openBooked || scanCompleted || reportReady) && when ? when.day : "Choose a time"}
            />
            <ProgressStep
              done={scanCompleted || reportReady}
              title="Scan done"
              detail={scanCompleted || reportReady ? "Attendance confirmed" : undefined}
              muted={!scanCompleted && !reportReady}
            />
            <ProgressStep
              active={scanCompleted && !reportReady}
              done={reportReady}
              title="Report in review"
              detail={
                reportReady
                  ? "Report uploaded"
                  : scanCompleted
                    ? "Waiting for your report"
                    : undefined
              }
              muted={!scanCompleted && !reportReady}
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

function ReferralRow({
  onView,
  busy,
  tone,
}: {
  onView: () => void;
  busy: boolean;
  tone: "dark" | "light";
}) {
  const dark = tone === "dark";
  return (
    <div
      className={cn(
        "mt-5 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3",
        dark ? "bg-white/10" : "border border-[#e6ebe3] bg-[#f4f7f2]"
      )}
    >
      <span
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-xl",
          dark ? "bg-white/10 text-[#e6ebe3]" : "bg-white text-[#5c7a52]"
        )}
      >
        <FileText className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium", dark ? "text-white" : "text-[#34412f]")}>
          Your referral
        </p>
        <p className={cn("text-xs", dark ? "text-white/75" : "text-[#5c7a52]")}>
          Have it ready when you get to your appointment.
        </p>
      </div>
      <Button
        type="button"
        className={cn(
          "rounded-full",
          dark
            ? "bg-white/15 text-white hover:bg-white/25"
            : "bg-[#5c7a52] text-white hover:bg-[#4a6243]"
        )}
        disabled={busy}
        onClick={onView}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
        View letter
      </Button>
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
