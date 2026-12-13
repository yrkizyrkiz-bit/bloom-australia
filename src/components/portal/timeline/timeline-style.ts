import {
  Bell,
  CalendarCheck,
  ClipboardList,
  Stethoscope,
  Target,
  TestTube,
  type LucideIcon,
} from "lucide-react";
import type { TimelineKind, TimelineState } from "@/lib/portal/timeline";

export const TIMELINE_KIND_ICON: Record<TimelineKind, LucideIcon> = {
  consultation: Stethoscope,
  blood_test: TestTube,
  appointment: CalendarCheck,
  results: ClipboardList,
  reminder: Bell,
  goal: Target,
};

/** Chip colours. The wording carries the meaning; colour only supports it. */
export const TIMELINE_STATE_CLASS: Record<TimelineState, string> = {
  to_book: "border-amber-200 bg-amber-50 text-amber-800",
  booked: "border-primary/20 bg-primary/10 text-primary",
  awaiting_results: "border-sky-200 bg-sky-50 text-sky-800",
  completed: "border-emerald-200 bg-emerald-50 text-emerald-800",
  cancelled: "border-border bg-muted text-muted-foreground",
  missed: "border-rose-200 bg-rose-50 text-rose-800",
  past: "border-border bg-muted text-muted-foreground",
};
