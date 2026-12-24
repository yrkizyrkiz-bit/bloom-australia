"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CalendarClock, CheckCircle, MapPin, Stethoscope, Video, XCircle } from "lucide-react";
import { toast } from "sonner";
import { BookingChangeHistory } from "@/components/admin/BookingChangeHistory";
import { formatSydneyDate, formatSydneyTime } from "@/lib/sydney-time";

const APPOINTMENT_STATUS_VALUES = new Set([
  "SCHEDULED",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
]);

const BOOKING_STATUS_OPTIONS = [
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "BOOKING_CONFIRMED", label: "Booking Confirmed" },
  { value: "SLOT_HELD", label: "Slot Held" },
  { value: "BOOKING_RESCHEDULED", label: "Rescheduled" },
  { value: "COMPLETED", label: "Completed" },
  { value: "BOOKING_COMPLETED", label: "Booking Completed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "BOOKING_CANCELLED", label: "Booking Cancelled" },
  { value: "NO_SHOW", label: "No Show" },
  { value: "BOOKING_NO_SHOW", label: "Booking No Show" },
] as const;

const COMPLETED_STATUSES = new Set(["COMPLETED", "BOOKING_COMPLETED"]);
const CANCELLED_STATUSES = new Set(["CANCELLED", "BOOKING_CANCELLED"]);

export type MemberBookingDetails = {
  id: string;
  status: string;
  scheduledAt: string;
  duration?: number | null;
  location?: string | null;
  online?: boolean;
  typeLabel?: string | null;
  title?: string | null;
  doctorName?: string | null;
  assignedName?: string | null;
  bookedBy?: string | null;
  bookedAt?: string | null;
  source?: string | null;
  type?: string | null;
};

function formatStatusLabel(status: string): string {
  return (
    BOOKING_STATUS_OPTIONS.find((option) => option.value === status)?.label ??
    status.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

function canManageBooking(status: string): boolean {
  return !CANCELLED_STATUSES.has(status) && !COMPLETED_STATUSES.has(status);
}

function isOnlineBooking(booking: MemberBookingDetails): boolean {
  return booking.online === true || booking.location === "Online" || booking.location === "Video";
}

export function MemberBookingDetailsDialog({
  open,
  onOpenChange,
  booking,
  patientName,
  patientEmail,
  canUpdateStatus,
  onStatusChanged,
  onReschedule,
  onCancel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  booking: MemberBookingDetails | null;
  patientName: string;
  patientEmail?: string | null;
  canUpdateStatus: boolean;
  onStatusChanged: (bookingId: string, status: string) => void;
  onReschedule: (booking: MemberBookingDetails) => void;
  onCancel: (booking: MemberBookingDetails) => void;
}) {
  const [savingStatus, setSavingStatus] = useState(false);

  const handleStatusChange = async (status: string) => {
    if (!booking || status === booking.status) return;
    setSavingStatus(true);
    try {
      const res = await fetch(`/api/admin/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_status", status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update status");
      onStatusChanged(booking.id, status);
      toast.success(`Booking status updated to ${formatStatusLabel(status)}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update status");
    } finally {
      setSavingStatus(false);
    }
  };

  const completedStatus = booking?.source === "appointment" ? "COMPLETED" : "BOOKING_COMPLETED";
  const canMarkCompleted = Boolean(
    booking && canUpdateStatus && canManageBooking(booking.status) && booking.status !== completedStatus
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Stethoscope className="w-5 h-5 text-primary" />
            Booking Details
          </DialogTitle>
        </DialogHeader>

        {booking && (
          <div className="space-y-4">
            <div className="p-3 bg-muted/50 rounded-lg">
              <p className="font-semibold">{patientName}</p>
              {patientEmail && (
                <p className="text-sm text-muted-foreground break-all">{patientEmail}</p>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-muted-foreground">Type</span>
                <Badge variant="outline">{booking.typeLabel || booking.title || "Booking"}</Badge>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="text-sm text-muted-foreground">Date</span>
                <span className="font-medium text-right">
                  {formatSydneyDate(booking.scheduledAt, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-muted-foreground">Time (AEST/AEDT)</span>
                <span className="font-medium">{formatSydneyTime(booking.scheduledAt)}</span>
              </div>
              {typeof booking.duration === "number" && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-muted-foreground">Duration</span>
                  <span className="font-medium">{booking.duration} minutes</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-muted-foreground">Location</span>
                <span className="font-medium flex items-center gap-1 text-right">
                  {isOnlineBooking(booking) ? (
                    <Video className="w-4 h-4" />
                  ) : (
                    <MapPin className="w-4 h-4" />
                  )}
                  {booking.location || "Not set"}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="text-sm text-muted-foreground">Assigned</span>
                <span className="font-medium text-right">
                  {booking.assignedName || booking.doctorName || "Unassigned"}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="text-sm text-muted-foreground">Booked by</span>
                <span className="font-medium text-right">{booking.bookedBy || patientName}</span>
              </div>
              {booking.bookedAt && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-sm text-muted-foreground">Booked</span>
                  <span className="font-medium text-right">
                    {formatSydneyDate(booking.bookedAt, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}{" "}
                    {formatSydneyTime(booking.bookedAt)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-muted-foreground">Status</span>
                {!canUpdateStatus ? (
                  <Badge variant="outline">{formatStatusLabel(booking.status)}</Badge>
                ) : (
                  <Select
                    value={booking.status}
                    onValueChange={handleStatusChange}
                    disabled={savingStatus}
                  >
                    <SelectTrigger className="w-[160px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BOOKING_STATUS_OPTIONS.filter((option) =>
                        booking.source === "appointment"
                          ? APPOINTMENT_STATUS_VALUES.has(option.value)
                          : true
                      ).map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>

            <BookingChangeHistory bookingId={booking.id} />

            <div className="flex flex-col gap-2 pt-4 border-t">
              {canMarkCompleted && (
                <Button
                  onClick={() => handleStatusChange(completedStatus)}
                  disabled={savingStatus}
                >
                  <CheckCircle className="w-4 h-4 mr-2" />
                  Mark completed
                </Button>
              )}
              {canManageBooking(booking.status) && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => onReschedule(booking)}
                  >
                    <CalendarClock className="w-4 h-4 mr-2" />
                    Reschedule
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1 text-red-600 hover:text-red-700"
                    onClick={() => onCancel(booking)}
                  >
                    <XCircle className="w-4 h-4 mr-2" />
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
