import { limbFactSentence, limbPairFacts, metricValueLabel } from "@/lib/dexa/spec-facts";
import type { DexaSpecMetric } from "@/lib/dexa/spec-types";

const LIMB_KEYS = ["left_arm_lean", "right_arm_lean", "left_leg_lean", "right_leg_lean"] as const;

export function DexaLimbBreakdown({
  metrics,
  tone = "member",
}: {
  metrics: readonly DexaSpecMetric[];
  tone?: "member" | "admin";
}) {
  const rows = LIMB_KEYS.flatMap((key) => metrics.filter((metric) => metric.key === key));
  if (rows.length === 0) return null;
  const notes = limbPairFacts(metrics).map(limbFactSentence);
  const muted = tone === "admin" ? "text-muted-foreground" : "text-neutral-600";
  const title = tone === "admin" ? "text-foreground" : "text-neutral-900";
  const border = tone === "admin" ? "border-border" : "border-neutral-200";

  return (
    <div className={`rounded-xl border px-4 py-3 ${border}`}>
      <p className={`text-sm font-medium ${title}`}>Left and right limb lean mass</p>
      <dl className="mt-2 grid gap-2 sm:grid-cols-2">
        {rows.map((metric) => (
          <div key={metric.key} className="flex items-baseline justify-between gap-3 text-sm">
            <dt className={muted}>{metric.label}</dt>
            <dd className={`font-medium tabular-nums ${title}`}>
              {metricValueLabel(metric.display, metric.unit)}
            </dd>
          </div>
        ))}
      </dl>
      {notes.length > 0 ? <p className={`mt-2 text-xs ${muted}`}>{notes.join(" ")}</p> : null}
    </div>
  );
}
