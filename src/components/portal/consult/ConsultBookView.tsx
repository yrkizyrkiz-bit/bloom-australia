"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, Clock3 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { ConsultBookingCalendar } from "@/components/portal/consult/ConsultBookingCalendar";
import { ConsultationVideo } from "@/components/portal/journey/ConsultationVideo";
import { RescheduleVisitButton } from "@/components/portal/journey/RescheduleVisitButton";
import { memberMeetState } from "@/lib/telehealth/access";
import type { UnifiedSlot } from "@/lib/bookings/unified-availability";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { cn } from "@/lib/utils";

type ConsultBooking = {
  id: string;
  scheduledAt: string;
  duration: number;
  status: string;
  doctorName: string | null;
  appointmentType: string;
  meetUrl: string | null;
};

function formatWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: "—", time: "" };
  return {
    day: new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Sydney",
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(date),
    time: new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Sydney",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date),
  };
}

const cardShadow = "shadow-[0_18px_40px_-24px_rgba(26,26,26,0.35)]";

/** Member doctor calendar for booking a consultation. */
export function ConsultBookView() {
  const { data, isLoading, error, refetch } = useApi<{ booking: ConsultBooking | null }>(
    "/api/portal/consultations"
  );
  const [saving, setSaving] = useState(false);
  const booking = data?.booking ?? null;

  async function bookSlot(slot: UnifiedSlot) {
    setSaving(true);
    try {
      const response = await fetch("/api/portal/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId: slot.slotId, scheduledAt: slot.startTime }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not book that time");
      toast.success("Consultation booked");
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not book that time");
    } finally {
      setSaving(false);
    }
  }

  if (isLoading && !data) return <ListPageSkeleton label="Loading the doctor calendar" />;

  if (error) {
    return (
      <div className="space-y-5">
        <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">Doctor consultation</h1>
        <PortalErrorState title="We could not load your consultation booking" onRetry={refetch} />
      </div>
    );
  }

  const when = booking ? formatWhen(booking.scheduledAt) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[20px] bg-gradient-to-br from-[#5c7a52] to-[#2c3628] text-[#f8f4ec] shadow-[0_12px_28px_-20px_rgba(26,26,26,0.55)]">
          <CalendarDays className="h-7 w-7" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">Doctor consultation</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#5c7a52] sm:text-base">
            {booking
              ? "Your consultation is booked."
              : "Choose a time on the doctor calendar for your consultation."}
          </p>
        </div>
      </div>

      {booking && when ? (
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
            Your consultation is booked for {when.day}.
          </h2>
          <p className="mt-3 flex items-center gap-2 text-sm text-[#5c7a52]">
            <Clock3 className="h-4 w-4" aria-hidden />
            {when.time} Sydney time
            {booking.doctorName ? ` · ${booking.doctorName}` : ""}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {memberMeetState({ doctorStartedAt: null, meetUrl: booking.meetUrl }) === "ready" ? (
              <ConsultationVideo
                bookingId={booking.id}
                video="ready"
                className="inline-flex h-10 items-center rounded-full bg-[#5c7a52] px-4 text-sm font-medium text-white [&_button]:no-underline"
              />
            ) : null}
            <RescheduleVisitButton
              visit={{
                bookingId: booking.id,
                scheduledAt: booking.scheduledAt,
                when: `${when.day}, ${when.time}`,
                detail: booking.doctorName || "Doctor to be assigned",
                video: null,
              }}
              onDone={() => void refetch()}
              className="inline-flex h-10 items-center rounded-full border border-[#cdd8c6] px-4 text-sm font-medium text-[#34412f]"
            />
            <Button asChild variant="outline" className="rounded-full border-[#cdd8c6] text-[#34412f]">
              <Link href={MEMBER_ROUTES.timeline}>Back to Journey</Link>
            </Button>
          </div>
        </section>
      ) : (
        <section
          className={cn(
            "rounded-[28px] border border-[#e6ebe3] bg-[#f8f4ec] p-5 sm:p-6",
            cardShadow
          )}
        >
          <ConsultBookingCalendar saving={saving} onBook={bookSlot} />
        </section>
      )}
    </div>
  );
}
