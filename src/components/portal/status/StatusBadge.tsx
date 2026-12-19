import { AlertCircle, CheckCircle2, CircleDashed, HelpCircle, MinusCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  NOT_TESTED_LABEL,
  STATUS_LABEL,
  STATUS_MEANING,
  type MemberStatus,
} from "@/lib/biomarkers/status/vocabulary";
import {
  NOT_TESTED_BADGE_CLASS,
  statusBadgeClass,
  statusFillClass,
} from "@/lib/biomarkers/status/presentation";

/** Each status has its own icon, so colour is never the only signal. */
const STATUS_ICON: Record<MemberStatus, LucideIcon> = {
  optimal: CheckCircle2,
  suboptimal: MinusCircle,
  out_of_range: AlertCircle,
  unclassified: HelpCircle,
};

interface StatusBadgeProps {
  /** Pass null for a marker with no result. */
  status: MemberStatus | null;
  /** Replaces the standard status word. The colour and icon still follow `status`. */
  label?: string;
  size?: "sm" | "md";
  className?: string;
}

/** The only status badge in the member portal. */
export function StatusBadge({ status, label, size = "sm", className }: StatusBadgeProps) {
  const Icon = status ? STATUS_ICON[status] : CircleDashed;
  const text = label ?? (status ? STATUS_LABEL[status] : NOT_TESTED_LABEL);

  return (
    <span
      title={status ? STATUS_MEANING[status] : "No result for this marker yet."}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border font-medium",
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-sm",
        status ? statusBadgeClass(status) : NOT_TESTED_BADGE_CLASS,
        className
      )}
    >
      <Icon className={size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"} aria-hidden="true" />
      {text}
    </span>
  );
}

/** Small coloured dot. Decorative: always pair it with a text label. */
export function StatusDot({
  status,
  className,
}: {
  status: MemberStatus | null;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block h-2.5 w-2.5 shrink-0 rounded-full",
        status ? statusFillClass(status) : "bg-slate-300",
        className
      )}
    />
  );
}
