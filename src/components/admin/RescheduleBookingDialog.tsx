"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, ChevronLeft, ChevronRight, Calendar, Clock } from "lucide-react";
import { toast } from "sonner";
import {
  formatSydneyDate,
  formatSydneyTime,
  getSydneyYmd,
  sydneyLocalToUtc,
} from "@/lib/sydney-time";
import type { RescheduleDialogKind } from "@/lib/admin/reschedule-dialog-kind";
import { parseDexaClinicLocation } from "@/lib/dexa/roster";

interface UnifiedSlot {
  slotId: string;
  startTime: string;
  endTime: string;
  availabilityStatus: "AVAILABLE" | "LIMITED" | "BOOKED";
}

interface DaySlots {
  date: Date;
  dateKey: string;
  slots: UnifiedSlot[];
}

interface RescheduleBookingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bookingId: string;
  patientName: string;
  currentScheduledAt: string;
  onSuccess: () => void;
  /** Staff keeps the reason and email controls. Members use the same calendar and reschedule function. */
  audience?: "staff" | "member";
  bookingKind?: RescheduleDialogKind;
  location?: string | null;
}

function groupSlotsByDay(slots: UnifiedSlot[]): DaySlots[] {
  const map = new Map<string, DaySlots>();
  for (const slot of slots) {
    const date = new Date(slot.startTime);
    const dateKey = date.toDateString();
    if (!map.has(dateKey)) {
      map.set(dateKey, { date, dateKey, slots: [] });
    }
    map.get(dateKey)!.slots.push(slot);
  }
  return Array.from(map.values()).sort((a, b) => a.date.getTime() - b.date.getTime());
}

function toDatetimeLocalValue(iso: string): string {
  const ymd = getSydneyYmd(iso);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Australia/Sydney",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${ymd.year}-${pad(ymd.month + 1)}-${pad(ymd.day)}T${time}`;
}

function datetimeLocalToIso(value: string): string | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return null;
  return sydneyLocalToUtc(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5])
  ).toISOString();
}

function dialogTitle(kind: RescheduleDialogKind): string {
  if (kind === "dexa") return "Reschedule DEXA scan";
  if (kind === "vo2") return "Reschedule VO2 Max & Physical Assessment";
  if (kind === "appointment") return "Reschedule appointment";
  return "Reschedule consultation";
}

function clinicSlotKind(kind: RescheduleDialogKind): boolean {
  return kind === "dexa" || kind === "vo2";
}

export function RescheduleBookingDialog({
  open,
  onOpenChange,
  bookingId,
  patientName,
  currentScheduledAt,
  onSuccess,
  audience = "staff",
  bookingKind = "consult",
  location,
}: RescheduleBookingDialogProps) {
  const kind: RescheduleDialogKind = audience === "member" ? "consult" : bookingKind;
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [slots, setSlots] = useState<UnifiedSlot[]>([]);
  const [dayOffset, setDayOffset] = useState(0);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(true);
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const [selectedSlot, setSelectedSlot] = useState<UnifiedSlot | null>(null);
  const [reason, setReason] = useState("");
  const [notifyMember, setNotifyMember] = useState(true);
  const [clinicLocation, setClinicLocation] = useState("");
  const [clinicOptions, setClinicOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [manualTime, setManualTime] = useState("");

  const groupedSlots = useMemo(() => groupSlotsByDay(slots), [slots]);
  const visibleDays = clinicSlotKind(kind) ? groupedSlots.slice(dayOffset, dayOffset + 3) : groupedSlots;
  const activeDay = visibleDays[activeDayIndex];

  const fetchSlots = useCallback(async () => {
    if (kind === "appointment") {
      setSlots([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      if (clinicSlotKind(kind)) {
        const params = new URLSearchParams({
          daysAhead: "60",
          appointmentId: bookingId,
        });
        if (clinicLocation) params.set("location", clinicLocation);
        const availabilityPath =
          kind === "vo2" ? "/api/admin/vo2/availability" : "/api/admin/dexa/availability";
        const res = await fetch(`${availabilityPath}?${params.toString()}`);
        if (!res.ok) throw new Error("Failed to load availability");
        const data = await res.json();
        const availability = data.availability || {};
        setClinicOptions(availability.locations || []);
        if (!clinicLocation && availability.location) {
          setClinicLocation(availability.location);
        }
        setSlots(
          (availability.slots || []).map(
            (slot: { slotId: string; startTime: string; endTime: string }) => ({
              slotId: slot.slotId,
              startTime: slot.startTime,
              endTime: slot.endTime,
              availabilityStatus: "AVAILABLE" as const,
            })
          )
        );
        setActiveDayIndex(0);
        setSelectedSlot(null);
        return;
      }

      const res = await fetch(
        `/api/bookings/availability?appointmentType=PHONE_CONSULT&days=14&dayOffset=${dayOffset}&windowDays=3${audience === "staff" ? "&staffMode=true" : ""}`
      );
      if (!res.ok) throw new Error("Failed to load availability");
      const data = await res.json();
      setSlots(
        (data.slots || []).filter(
          (s: UnifiedSlot) => s.availabilityStatus !== "BOOKED"
        )
      );
      setCanGoBack(data.canGoBack ?? dayOffset > 0);
      setCanGoForward(data.canGoForward ?? true);
      setActiveDayIndex(0);
      setSelectedSlot(null);
    } catch {
      toast.error("Could not load available times");
      setSlots([]);
    } finally {
      setLoading(false);
    }
  }, [audience, bookingId, clinicLocation, kind, kind === "consult" ? dayOffset : 0]);

  useEffect(() => {
    if (open) {
      setReason("");
      setSelectedSlot(null);
      setDayOffset(0);
      setManualTime(toDatetimeLocalValue(currentScheduledAt));
      setClinicLocation(parseDexaClinicLocation(location) || location || "");
    }
  }, [open, currentScheduledAt, location]);

  useEffect(() => {
    if (!open) return;
    fetchSlots();
  }, [open, fetchSlots]);

  useEffect(() => {
    if (!clinicSlotKind(kind)) return;
    setCanGoBack(dayOffset > 0);
    setCanGoForward(dayOffset + 3 < groupedSlots.length);
    setActiveDayIndex(0);
  }, [kind, dayOffset, groupedSlots.length]);

  const handleSubmit = async () => {
    const scheduledAt =
      kind === "appointment"
        ? datetimeLocalToIso(manualTime)
        : selectedSlot?.startTime;
    const slotId = kind === "appointment" ? undefined : selectedSlot?.slotId;

    if (!scheduledAt) {
      toast.error("Please select a new time");
      return;
    }
    if (audience === "staff" && !reason.trim()) {
      toast.error("Please provide a reason for the reschedule");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        audience === "member" ? "/api/portal/bookings/reschedule" : `/api/admin/bookings/${bookingId}`,
        {
          method: audience === "member" ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            audience === "member"
              ? { bookingId, slotId, scheduledAt }
              : {
                  action: "reschedule",
                  slotId,
                  scheduledAt,
                  reason: reason.trim(),
                  notifyMember,
                  ...(clinicSlotKind(kind) ? { location: clinicLocation } : {}),
                }
          ),
        }
      );

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reschedule failed");

      toast.success("Booking rescheduled");
      onOpenChange(false);
      onSuccess();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reschedule failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{dialogTitle(kind)}</DialogTitle>
          <DialogDescription>
            {audience === "member" ? "Choose a new time. " : `Change the appointment time for ${patientName}. `}
            Current time:{" "}
            {formatSydneyDate(currentScheduledAt, {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}{" "}
            at {formatSydneyTime(currentScheduledAt)} (Sydney).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {clinicSlotKind(kind) && clinicOptions.length > 0 ? (
            <div className="space-y-2">
              <Label>Clinic location</Label>
              <Select
                value={clinicLocation}
                onValueChange={(value) => {
                  setClinicLocation(value);
                  setDayOffset(0);
                  setSelectedSlot(null);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select clinic" />
                </SelectTrigger>
                <SelectContent>
                  {clinicOptions.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {kind === "appointment" ? (
            <div className="space-y-2">
              <Label htmlFor="reschedule-manual-time">New time (Sydney)</Label>
              <Input
                id="reschedule-manual-time"
                type="datetime-local"
                value={manualTime}
                onChange={(event) => setManualTime(event.target.value)}
              />
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium">Select new time</Label>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    disabled={!canGoBack || loading}
                    onClick={() => setDayOffset((d) => Math.max(0, d - 3))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    disabled={!canGoForward || loading}
                    onClick={() => setDayOffset((d) => d + 3)}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {loading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : visibleDays.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  No available slots in this window. Try the next dates.
                </p>
              ) : (
                <>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {visibleDays.map((day, idx) => (
                      <button
                        key={day.dateKey}
                        type="button"
                        onClick={() => setActiveDayIndex(idx)}
                        className={`shrink-0 px-3 py-2 rounded-lg text-center text-xs border transition-colors ${
                          activeDayIndex === idx
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-muted/50 hover:bg-muted"
                        }`}
                      >
                        <div className="font-semibold">
                          {formatSydneyDate(day.date, { weekday: "short" })}
                        </div>
                        <div>{formatSydneyDate(day.date, { day: "numeric", month: "short" })}</div>
                      </button>
                    ))}
                  </div>

                  {activeDay && (
                    <div className="grid grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                      {activeDay.slots.map((slot) => {
                        const isSelected = selectedSlot?.slotId === slot.slotId;
                        return (
                          <button
                            key={slot.slotId}
                            type="button"
                            onClick={() => setSelectedSlot(slot)}
                            className={`px-2 py-2 rounded-lg text-xs border transition-colors ${
                              isSelected
                                ? "bg-primary text-primary-foreground border-primary"
                                : slot.availabilityStatus === "LIMITED"
                                  ? "border-amber-300 bg-amber-50 hover:bg-amber-100"
                                  : "hover:bg-muted"
                            }`}
                          >
                            <Clock className="h-3 w-3 inline mr-1" />
                            {formatSydneyTime(slot.startTime)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {selectedSlot && (
                <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-lg text-sm">
                  <Calendar className="h-4 w-4 text-green-700" />
                  <span>
                    New time:{" "}
                    <strong>
                      {formatSydneyDate(selectedSlot.startTime, {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      })}{" "}
                      at {formatSydneyTime(selectedSlot.startTime)}
                    </strong>
                  </span>
                </div>
              )}
            </>
          )}

          {audience === "staff" ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="reschedule-reason">Reason for change *</Label>
                <Textarea
                  id="reschedule-reason"
                  placeholder="e.g. Member requested different time, doctor unavailable..."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={2}
                />
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="notify-member"
                  checked={notifyMember}
                  onCheckedChange={(v) => setNotifyMember(v === true)}
                />
                <Label htmlFor="notify-member" className="text-sm font-normal cursor-pointer">
                  {clinicSlotKind(kind) ? "Notify member about the change" : "Email member about the change"}
                </Label>
              </div>
            </>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting || (kind === "appointment" ? !manualTime : !selectedSlot)}
          >
            {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Confirm reschedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
