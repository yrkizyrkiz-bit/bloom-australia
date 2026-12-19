"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import type { DexaAvailabilityResult, DexaSlot } from "@/lib/dexa/availability-types";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

function dateKeyInZone(isoOrDate: string | Date, timezone: string): string {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function monthLabel(year: number, monthIndex: number): string {
  return new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, monthIndex, 1))
  );
}

function formatSlotTime(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function timezoneLabel(timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-AU", {
      timeZone: timezone,
      timeZoneName: "shortOffset",
    }).formatToParts(new Date());
    const offset = parts.find((part) => part.type === "timeZoneName")?.value ?? "";
    const city = timezone.split("/").pop()?.replace(/_/g, " ") || timezone;
    return `${city}, Australia${offset ? ` (${offset})` : ""}`;
  } catch {
    return "Sydney, Australia";
  }
}

type Props = {
  saving?: boolean;
  confirmLabel?: string;
  onBook: (slot: DexaSlot, location: string) => void | Promise<void>;
  onBack?: () => void;
};

/** Month calendar + time slots for DEXA clinician roster booking. */
export function DexaBookingCalendar({
  saving = false,
  confirmLabel = "Book your appointment",
  onBook,
  onBack,
}: Props) {
  const [location, setLocation] = useState<string | null>(null);
  const availabilityUrl = location
    ? `/api/portal/dexa/availability?daysAhead=60&location=${encodeURIComponent(location)}`
    : "/api/portal/dexa/availability?daysAhead=60";
  const { data, isLoading, error, refetch } = useApi<{ availability: DexaAvailabilityResult }>(availabilityUrl);
  const availability =
    data?.availability && (!location || !data.availability.location || data.availability.location === location)
      ? data.availability
      : null;
  const timezone = availability?.timezone || "Australia/Sydney";
  const slots = availability?.slots ?? [];
  const locations = availability?.locations ?? [];

  useEffect(() => {
    if (!location && availability?.defaultLocation) setLocation(availability.defaultLocation);
  }, [availability?.defaultLocation, location]);

  const slotsByDay = useMemo(() => {
    const map = new Map<string, DexaSlot[]>();
    for (const slot of slots) {
      const key = dateKeyInZone(slot.startTime, timezone);
      const list = map.get(key) ?? [];
      list.push(slot);
      map.set(key, list);
    }
    return map;
  }, [slots, timezone]);

  const firstAvailableKey = useMemo(() => {
    const keys = [...slotsByDay.keys()].sort();
    return keys[0] ?? null;
  }, [slotsByDay]);

  const now = new Date();
  const [cursor, setCursor] = useState(() => ({
    year: now.getFullYear(),
    month: now.getMonth(),
  }));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedDay && firstAvailableKey) {
      setSelectedDay(firstAvailableKey);
      const [y, m] = firstAvailableKey.split("-").map(Number);
      if (y && m) setCursor({ year: y, month: m - 1 });
    }
  }, [firstAvailableKey, selectedDay]);

  const selectedSlots = selectedDay ? slotsByDay.get(selectedDay) ?? [] : [];
  const selectedSlot = selectedSlots.find((slot) => slot.slotId === selectedSlotId) ?? null;

  const grid = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    const startPad = (first.getDay() + 6) % 7; // Monday-first
    const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const cells: Array<{ day: number; key: string; inMonth: boolean } | null> = [];
    for (let i = 0; i < startPad; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const key = `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      cells.push({ day, key, inMonth: true });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [cursor]);

  const todayKey = dateKeyInZone(now, timezone);

  function shiftMonth(delta: number) {
    setCursor((prev) => {
      const date = new Date(prev.year, prev.month + delta, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });
  }

  return (
    <div className="space-y-4">
        <h3 className="font-serif text-2xl tracking-tight text-[#34412f]">Select date &amp; time</h3>

        {locations.length > 0 ? (
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-[#34412f]">Clinic location</span>
            <select
              value={location ?? availability?.defaultLocation ?? ""}
              onChange={(event) => {
                setLocation(event.target.value);
                setSelectedDay(null);
                setSelectedSlotId(null);
              }}
              className="h-10 w-full rounded-full border border-[#e6ebe3] bg-white px-4 text-sm text-[#34412f] outline-none focus-visible:ring-2 focus-visible:ring-[#5c7a52] sm:w-72"
            >
              {locations.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <div className="flex items-start gap-2 rounded-2xl border border-[#e6ebe3] bg-white/70 px-3 py-2.5 text-sm text-[#34412f]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#5c7a52]" aria-hidden />
          <p>This appointment requires fasting for 2 hours beforehand (water is fine).</p>
        </div>

        {isLoading && !availability ? (
          <div className="flex items-center justify-center gap-2 rounded-[20px] border border-[#e6ebe3] bg-white py-16 text-sm text-[#5c7a52]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Loading available times…
          </div>
        ) : error ? (
          <div className="rounded-[20px] border border-[#e6ebe3] bg-white p-5 text-sm">
            <p className="text-[#34412f]">We could not load DEXA times.</p>
            <Button
              type="button"
              variant="outline"
              className="mt-3 rounded-full border-[#cdd8c6] text-[#34412f]"
              onClick={() => void refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (
          <>
            <div className="rounded-[20px] border border-[#e6ebe3] bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Previous month"
                  className="rounded-full p-2 text-[#5c7a52] hover:bg-[#f4f7f2]"
                  onClick={() => shiftMonth(-1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <p className="text-sm font-semibold text-[#34412f]">
                  {monthLabel(cursor.year, cursor.month)}
                </p>
                <button
                  type="button"
                  aria-label="Next month"
                  className="rounded-full p-2 text-[#5c7a52] hover:bg-[#f4f7f2]"
                  onClick={() => shiftMonth(1)}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#7e9a72]">
                {WEEKDAYS.map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {grid.map((cell, index) => {
                  if (!cell) return <span key={`pad-${index}`} className="h-10" />;
                  const hasSlots = slotsByDay.has(cell.key);
                  const selected = selectedDay === cell.key;
                  const past = cell.key < todayKey;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      disabled={!hasSlots || past}
                      onClick={() => {
                        setSelectedDay(cell.key);
                        setSelectedSlotId(null);
                      }}
                      className={cn(
                        "flex h-10 items-center justify-center rounded-full text-sm transition-colors",
                        past && "text-[#cdd8c6]",
                        !past && !hasSlots && "text-[#7e9a72]",
                        hasSlots && !selected && "bg-[#e6ebe3] font-medium text-[#2c3628] hover:bg-[#d5e0d0]",
                        selected && "bg-[#5c7a52] font-semibold text-white"
                      )}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[#e6ebe3] bg-white/70 px-3 py-2 text-sm text-[#5c7a52]">
              {timezoneLabel(timezone)}
            </div>

            {availability?.warning ? (
              <p className="text-sm text-[#5c7a52]">{availability.warning}</p>
            ) : availability && !availability.hasRoster ? (
              <p className="text-sm text-[#5c7a52]">
                {availability.warning ||
                  "No DEXA clinician calendar is set up yet. Contact your care team."}
              </p>
            ) : null}

            {selectedDay && selectedSlots.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-medium text-[#34412f]">Available times</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {selectedSlots.map((slot) => {
                    const active = selectedSlotId === slot.slotId;
                    return (
                      <button
                        key={slot.slotId}
                        type="button"
                        onClick={() => setSelectedSlotId(slot.slotId)}
                        className={cn(
                          "rounded-full border px-3 py-2 text-sm transition-colors",
                          active
                            ? "border-[#5c7a52] bg-[#5c7a52] text-white"
                            : "border-[#e6ebe3] bg-white text-[#34412f] hover:border-[#5c7a52]"
                        )}
                      >
                        {formatSlotTime(slot.startTime, timezone)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : selectedDay ? (
              <p className="text-sm text-[#5c7a52]">No open times on this day.</p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {onBack ? (
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-full border-[#cdd8c6] text-[#34412f]"
                  onClick={onBack}
                >
                  Back
                </Button>
              ) : (
                <Button asChild variant="outline" className="rounded-full border-[#cdd8c6] text-[#34412f]">
                  <Link href={MEMBER_ROUTES.timeline}>Back</Link>
                </Button>
              )}
              <Button
                type="button"
                className="rounded-full bg-[#34412f] text-[#f8f4ec] hover:bg-[#2c3628]"
                disabled={!selectedSlot || saving}
                onClick={() =>
                  selectedSlot &&
                  void onBook(selectedSlot, location ?? availability?.defaultLocation ?? "")
                }
              >
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                {confirmLabel}
              </Button>
            </div>
          </>
        )}
    </div>
  );
}
