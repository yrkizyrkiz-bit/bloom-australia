"use client";

import { useState } from "react";
import { RescheduleBookingDialog } from "@/components/admin/RescheduleBookingDialog";
import type { StepVisit } from "@/lib/portal/care-journey";

/** Opens the shared reschedule calendar for a visit that is already booked. */
export function RescheduleVisitButton({
  visit,
  className,
  onDone,
}: {
  visit: StepVisit;
  className?: string;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (!visit.bookingId) return null;

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        Reschedule
      </button>
      <RescheduleBookingDialog
        open={open}
        onOpenChange={setOpen}
        bookingId={visit.bookingId}
        patientName=""
        currentScheduledAt={visit.scheduledAt}
        audience="member"
        onSuccess={() => {
          setOpen(false);
          onDone?.();
        }}
      />
    </>
  );
}
