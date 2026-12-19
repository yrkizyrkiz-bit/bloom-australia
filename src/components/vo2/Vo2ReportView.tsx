"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "@/lib/utils";
import { WIDE_TABLE_FIRST_COLUMN, WideTable } from "@/components/results/WideTable";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import {
  VO2_GLOSSARY,
  VO2_PERCENTILE_BANDS,
  formatVo2Change,
  formatVo2Clock,
  formatVo2Number,
  formatVo2StartTime,
  vo2LoadPlot,
  vo2Method,
  vo2Metrics,
  vo2PeakTime,
  vo2PercentileBand,
  vo2PercentilePosition,
  vo2Stats,
  vo2ThresholdTime,
  vo2ZoneRows,
} from "@/lib/vo2/display";
import {
  VO2_ZONES,
  type Vo2ReportData,
  type Vo2Sample,
  type Vo2SampleField,
  type Vo2Threshold,
} from "@/lib/vo2/report";

interface Vo2ReportViewProps {
  report: Vo2ReportData;
  /** The member's test before this one, to show what changed. */
  previous?: Vo2ReportData | null;
  className?: string;
}

const CARD = "rounded-2xl border border-border bg-card";
const SECTION_TITLE = "font-serif text-xl text-foreground";
// Cells sit closer together on a phone, so more of a table fits before it has to scroll.
// The side padding narrows with the screen: 12 px from 640 px wide, down to 4 px at 320 px.
// It is one class, so a cell that sets pl-0 or pr-0 still overrides it at every width.
const CELL_PAD = "px-[clamp(0.25rem,2.5vw_-_4px,0.75rem)]";
const TH = `${CELL_PAD} py-2 text-right text-xs font-medium text-muted-foreground`;
const TD = `${CELL_PAD} py-2 text-right tabular-nums text-foreground`;

/** Colours of the five training zones, in the order the analyser's report draws them. */
const ZONE_COLOURS = ["bg-zinc-300", "bg-sky-200", "bg-green-300", "bg-yellow-200", "bg-orange-300"];

/** Shades of the comparison scale, lowest band first. */
const PERCENTILE_COLOURS = [
  "bg-zinc-500",
  "bg-zinc-400",
  "bg-zinc-300",
  "bg-zinc-200",
  "bg-sky-300",
  "bg-sky-600",
];

const COLOURS = {
  vo2: "#1d6fb8",
  hr: "#c81e1e",
  ve: "#15803d",
  rf: "#0891b2",
  tv: "#d97706",
  feO2: "#c026d3",
  eqO2: "#4f46e5",
  power: "#9ca3af",
};

interface Series {
  field: Vo2SampleField;
  name: string;
  unit: string;
  colour: string;
  axis: "left" | "right";
  decimals: number;
}

/**
 * The VO2 max test report: the same sections the analyser prints, in the same order.
 * Headline numbers, thresholds, how the result compares, training zones, then the charts.
 */
export function Vo2ReportView({ report, previous = null, className }: Vo2ReportViewProps) {
  const metrics = useMemo(() => vo2Metrics(report, previous), [report, previous]);
  const zoneRows = useMemo(() => vo2ZoneRows(report), [report]);
  const marks = useMemo(() => {
    const list: Array<{ t: number; label: string }> = [];
    const vt1 = vo2ThresholdTime(report, report.thresholds.vt1.heartRate);
    const vt2 = vo2ThresholdTime(report, report.thresholds.vt2.heartRate);
    const peak = vo2PeakTime(report);
    if (vt1 !== null) list.push({ t: vt1, label: "VT1" });
    if (vt2 !== null) list.push({ t: vt2, label: "VT2" });
    if (peak !== null) list.push({ t: peak, label: "VO2 max" });
    return list;
  }, [report]);
  const loadByHeartRate = useMemo(() => vo2LoadPlot(report, "hr"), [report]);
  const loadByOxygen = useMemo(() => vo2LoadPlot(report, "vo2"), [report]);
  const startTime = formatVo2StartTime(report.startTime);
  const { vt1, vt2 } = report.thresholds;
  const hasThresholds = [vt1, vt2].some((entry) => entry.heartRate !== null || entry.powerW !== null);
  const equipment = report.devices.filter((device) => device.measures.length > 0);

  return (
    <article className={cn("space-y-6", className)}>
      <header className={cn(CARD, "p-5 sm:p-6")}>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          VO2 max test report
        </p>
        <h2 className="mt-1 font-serif text-2xl text-foreground">
          {report.testDate ? dayKeyLabel(report.testDate) : "Test date not entered"}
        </h2>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Detail
            label="Test date"
            value={
              report.testDate
                ? `${dayKeyLabel(report.testDate)}${startTime ? `, ${startTime}` : ""}`
                : null
            }
          />
          <Detail label="Activity" value={report.activity} />
          <Detail label="Workout" value={report.workoutName} />
          <Detail
            label="Length of test"
            value={report.elapsedSeconds !== null ? formatVo2Clock(report.elapsedSeconds) : null}
          />
          <Detail
            label="Age at test"
            value={report.ageYears !== null ? `${formatVo2Number(report.ageYears, 0, 0)} years` : null}
          />
          <Detail
            label="Sex"
            value={report.sex === "female" ? "Female" : report.sex === "male" ? "Male" : null}
          />
          <Detail
            label="Height"
            value={report.heightCm !== null ? `${formatVo2Number(report.heightCm, 0, 1)} cm` : null}
          />
          <Detail
            label="Weight"
            value={report.weightKg !== null ? `${formatVo2Number(report.weightKg, 0, 1)} kg` : null}
          />
        </dl>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={cn(CARD, "p-5 sm:p-6")}>
          <h3 className={SECTION_TITLE}>Maximal metrics</h3>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {metrics.map((metric) => (
              <div key={metric.key} className="rounded-xl bg-muted/40 p-3">
                <dt className="text-sm text-muted-foreground">{metric.label}</dt>
                {/* The unit drops under the number when a narrow tile has no room beside it. */}
                <dd className="mt-1 flex flex-wrap items-baseline gap-x-1">
                  <span className="text-2xl font-semibold tabular-nums text-foreground">
                    {formatVo2Number(metric.value, metric.decimals, metric.decimals)}
                  </span>
                  <span className="text-xs text-muted-foreground">{metric.unit}</span>
                  {metric.change !== null && previous?.testDate && (
                    <span className="mt-1 w-full text-xs text-muted-foreground">
                      {changeText(metric.change, metric.decimals)} {dayKeyLabel(previous.testDate)}
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            These are the values at the moment of VO2 max.
          </p>
        </section>

        <section className={cn(CARD, "p-5 sm:p-6")}>
          <h3 className={SECTION_TITLE}>Ventilatory thresholds</h3>
          {hasThresholds ? (
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={cn(TH, "pl-0 text-left")}>Measure</th>
                  <th scope="col" className={TH}>VT1</th>
                  <th scope="col" className={cn(TH, "pr-0")}>VT2</th>
                </tr>
              </thead>
              <tbody>
                <ThresholdRow label="Heart rate" unit="bpm" field="heartRate" vt1={vt1} vt2={vt2} />
                <ThresholdRow label="Power" unit="W" field="powerW" vt1={vt1} vt2={vt2} />
                {(vt1.caloriesPerHour !== null || vt2.caloriesPerHour !== null) && (
                  <ThresholdRow label="Calories" unit="kcal/hr" field="caloriesPerHour" vt1={vt1} vt2={vt2} />
                )}
              </tbody>
            </table>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">No threshold was found in this test.</p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Thresholds are points where your breathing changed pace. VT1 is where breathing starts to
            rise faster than oxygen use. VT2 is the hardest effort you could hold steady.
          </p>
        </section>
      </div>

      {report.percentile !== null && <PercentileScale percentile={report.percentile} />}

      {zoneRows.length > 0 && (
        <section className={cn(CARD, "p-5 sm:p-6")}>
          <h3 className={SECTION_TITLE}>Training zones</h3>
          {/* On a phone the five zones do not fit side by side, so each zone gets its own row. */}
          <ul className="mt-4 space-y-2 sm:hidden" aria-hidden>
            {zoneRows.map((row, index) => (
              <li key={row.zone} className="flex overflow-hidden rounded-xl bg-muted/40">
                <span className={cn("w-2 shrink-0", ZONE_COLOURS[index])} />
                <div className="min-w-0 flex-1 px-3 py-2.5">
                  <p className="text-sm font-medium text-foreground">
                    {row.name} <span className="font-normal text-muted-foreground">Zone {row.zone}</span>
                  </p>
                  <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
                    {row.heartRate && (
                      <>
                        <span className="text-muted-foreground">Heart rate</span>
                        <span className="tabular-nums text-foreground">{row.heartRate} bpm</span>
                      </>
                    )}
                    {row.calories && (
                      <>
                        <span className="text-muted-foreground">Calories</span>
                        <span className="tabular-nums text-foreground">{row.calories} kcal/hr</span>
                      </>
                    )}
                    {row.power && (
                      <>
                        <span className="text-muted-foreground">Power</span>
                        <span className="tabular-nums text-foreground">{row.power} W</span>
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 hidden overflow-x-auto sm:block" aria-hidden>
            <div className="min-w-[420px]">
              <div className="grid grid-cols-5 text-center text-xs text-muted-foreground">
                {VO2_ZONES.map((name, index) => (
                  <span key={name}>Zone {index + 1}</span>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-5 overflow-hidden rounded-lg text-center text-sm font-medium text-black/80">
                {VO2_ZONES.map((name, index) => (
                  <span key={name} className={cn("px-1 py-1.5", ZONE_COLOURS[index])}>
                    {name}
                  </span>
                ))}
              </div>
              <ZoneEdges label="Heart rate, bpm" edges={report.zones.heartRate} />
              <ZoneEdges label="Calories, kcal/hr" edges={report.zones.caloriesPerHour} />
              <ZoneEdges label="Power, W" edges={report.zones.powerW} />
            </div>
          </div>
          {/* The wrapper is hidden, not the table: a table ignores the one-pixel width and
              would widen the page on a phone. */}
          <div className="sr-only">
            <table>
              <caption>Training zones</caption>
              <thead>
                <tr>
                  <th scope="col">Zone</th>
                  <th scope="col">Heart rate, bpm</th>
                  <th scope="col">Calories, kcal/hr</th>
                  <th scope="col">Power, W</th>
                </tr>
              </thead>
              <tbody>
                {zoneRows.map((row) => (
                  <tr key={row.zone}>
                    <th scope="row">
                      Zone {row.zone}, {row.name}
                    </th>
                    <td>{row.heartRate ?? "Not given"}</td>
                    <td>{row.calories ?? "Not given"}</td>
                    <td>{row.power ?? "Not given"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            <span className="hidden sm:inline">Each number is where one zone ends and the next begins. </span>
            Zones are set from your thresholds. When a threshold was not found, they are set from how
            your oxygen use, heart rate and power rose together.
          </p>
        </section>
      )}

      {report.samples.length > 0 && (
        <>
          <TimeChart
            title="Metabolic"
            samples={report.samples}
            marks={marks}
            series={[
              { field: "vo2", name: "VO2", unit: "mL/kg/min", colour: COLOURS.vo2, axis: "right", decimals: 1 },
              { field: "hr", name: "Heart rate", unit: "bpm", colour: COLOURS.hr, axis: "left", decimals: 0 },
            ]}
          />
          <TimeChart
            title="Ventilation"
            samples={report.samples}
            marks={marks}
            series={[
              { field: "ve", name: "Ventilation", unit: "L/min", colour: COLOURS.ve, axis: "left", decimals: 1 },
              { field: "rf", name: "Breathing rate", unit: "breaths/min", colour: COLOURS.rf, axis: "left", decimals: 1 },
              { field: "tv", name: "Tidal volume", unit: "L", colour: COLOURS.tv, axis: "right", decimals: 1 },
            ]}
          />
          <TimeChart
            title="Gas exchange"
            samples={report.samples}
            marks={marks}
            series={[
              { field: "eqO2", name: "EqO2", unit: "", colour: COLOURS.eqO2, axis: "left", decimals: 1 },
              { field: "feO2", name: "FeO2", unit: "%", colour: COLOURS.feO2, axis: "right", decimals: 1 },
            ]}
          />
        </>
      )}

      {(loadByHeartRate || loadByOxygen) && (
        <div className="grid gap-6 lg:grid-cols-2">
          {loadByHeartRate && (
            <LoadChart title="Load against heart rate" axis="Heart rate, bpm" plot={loadByHeartRate} decimals={0} />
          )}
          {loadByOxygen && (
            <LoadChart title="Load against VO2" axis="VO2, mL/kg/min" plot={loadByOxygen} decimals={1} />
          )}
        </div>
      )}

      {report.samples.length > 0 && <Readings report={report} />}

      {(report.notes || report.protocol || report.protocolName || equipment.length > 0) && (
        <section className={cn(CARD, "p-5 sm:p-6")}>
          <h3 className={SECTION_TITLE}>About this test</h3>
          <dl className="mt-3 space-y-3 text-sm">
            {(report.protocolName || report.protocol) && (
              <div>
                <dt className="font-medium text-foreground">How the test ran</dt>
                <dd className="mt-0.5 text-muted-foreground">{protocolText(report)}</dd>
              </div>
            )}
            {report.notes && (
              <div>
                <dt className="font-medium text-foreground">Note from the test</dt>
                <dd className="mt-0.5 text-muted-foreground">{report.notes}</dd>
              </div>
            )}
            {equipment.length > 0 && (
              <div>
                <dt className="font-medium text-foreground">Equipment</dt>
                <dd className="mt-0.5 text-muted-foreground">
                  <ul className="space-y-0.5">
                    {equipment.map((device) => (
                      <li key={device.name}>
                        {device.name}: {device.measures.join(", ")}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
          </dl>
        </section>
      )}

      <section className={cn(CARD, "p-5 sm:p-6")}>
        <details>
          <summary className="-my-2.5 cursor-pointer rounded-md py-2.5 text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
            What these measures mean
          </summary>
          <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {VO2_GLOSSARY.map((entry) => (
              <div key={entry.term}>
                <dt className="text-sm font-medium text-foreground">{entry.term}</dt>
                <dd className="text-sm text-muted-foreground">{entry.meaning}</dd>
              </div>
            ))}
          </dl>
          <h4 className="mt-5 text-sm font-medium text-foreground">How the numbers are worked out</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {vo2Method(report).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </details>
      </section>
    </article>
  );
}

/** "+3.2 since" or, when the number shown has not moved, "Same as". The date follows. */
function changeText(change: number, decimals: number): string {
  const text = formatVo2Change(change, decimals, decimals);
  return Number(text) === 0 ? "Same as" : `${text} since`;
}

function protocolText(report: Vo2ReportData): string {
  const parts: string[] = [];
  if (report.protocolName) parts.push(`${report.protocolName}.`);
  const steps = report.protocol;
  if (steps) {
    const watts = (value: number | null) => (value === null ? "" : ` at ${formatVo2Number(value, 0, 0)} W`);
    if (steps.warmUpMinutes !== null) {
      parts.push(`Warm up of ${formatVo2Number(steps.warmUpMinutes, 0, 1)} min${watts(steps.warmUpPowerW)}.`);
    }
    if (steps.stepPowerW !== null && steps.stepMinutes !== null) {
      parts.push(
        `Steps of ${formatVo2Number(steps.stepPowerW, 0, 0)} W every ${formatVo2Number(steps.stepMinutes, 0, 1)} min${
          steps.startPowerW !== null ? `, starting at ${formatVo2Number(steps.startPowerW, 0, 0)} W` : ""
        }.`
      );
    }
    if (steps.coolDownMinutes !== null) {
      parts.push(`Cool down of ${formatVo2Number(steps.coolDownMinutes, 0, 1)} min${watts(steps.coolDownPowerW)}.`);
    }
    if (parts.length > (report.protocolName ? 1 : 0)) parts.push("This is the plan set for the test.");
  }
  return parts.join(" ");
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-foreground">{value ?? "Not in the test files"}</dd>
    </div>
  );
}

function ThresholdRow({
  label,
  unit,
  field,
  vt1,
  vt2,
}: {
  label: string;
  unit: string;
  field: keyof Vo2Threshold;
  vt1: Vo2Threshold;
  vt2: Vo2Threshold;
}) {
  const cell = (value: number | null) =>
    value === null ? (
      <span className="whitespace-nowrap text-sm font-normal text-muted-foreground">Not found</span>
    ) : (
      formatVo2Number(value, 0, 0)
    );
  return (
    <tr className="border-b border-border/60 last:border-b-0">
      <th scope="row" className="py-2.5 pr-3 text-left font-normal text-foreground">
        {label} <span className="text-muted-foreground">({unit})</span>
      </th>
      <td className={cn(TD, "text-lg font-semibold")}>{cell(vt1[field])}</td>
      <td className={cn(TD, "pr-0 text-lg font-semibold")}>{cell(vt2[field])}</td>
    </tr>
  );
}

/** One measure's four edges, each printed under the join between two zones. */
function ZoneEdges({ label, edges }: { label: string; edges: number[] }) {
  if (edges.length !== VO2_ZONES.length - 1) return null;
  return (
    <div className="mt-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="relative mt-0.5 h-6">
        {edges.map((edge, index) => (
          <span
            key={index}
            className="absolute -translate-x-1/2 text-base font-medium tabular-nums text-foreground"
            style={{ left: `${(index + 1) * 20}%` }}
          >
            {formatVo2Number(edge, 0, 0)}
          </span>
        ))}
      </div>
    </div>
  );
}

function PercentileScale({ percentile }: { percentile: number }) {
  const position = vo2PercentilePosition(percentile);
  return (
    <section className={cn(CARD, "p-5 sm:p-6")}>
      <h3 className={SECTION_TITLE}>How your VO2 max compares to others</h3>
      <div
        className="mt-10"
        role="img"
        aria-label={`Your VO2 max is at the ${percentile}th percentile, in the band the analyser's report labels ${vo2PercentileBand(percentile)}`}
      >
        <div className="relative">
          <div className="flex h-3 overflow-hidden rounded-full">
            {VO2_PERCENTILE_BANDS.map((entry, index) => (
              <div key={entry.label} className={PERCENTILE_COLOURS[index]} style={{ width: `${entry.width}%` }} />
            ))}
          </div>
          <span
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-foreground bg-card px-2.5 py-0.5 text-sm font-semibold tabular-nums text-foreground"
            style={{ left: `${Math.min(96, Math.max(4, position))}%` }}
          >
            {percentile}%
          </span>
        </div>
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {VO2_PERCENTILE_BANDS.map((entry, index) => (
          <li key={entry.label} className="flex items-center gap-1.5">
            <span className={cn("h-2.5 w-2.5 rounded-sm", PERCENTILE_COLOURS[index])} aria-hidden />
            {entry.label}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        The percentile and the bands are the ones printed on the analyser&apos;s report. They compare
        your VO2 max with people of your age and sex, so you can track change over time.
      </p>
    </section>
  );
}

function useMounted(): boolean {
  // Charts measure their box, so they are drawn once the page is in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

function TimeChart({
  title,
  samples,
  series,
  marks,
}: {
  title: string;
  samples: Vo2Sample[];
  series: Series[];
  marks: Array<{ t: number; label: string }>;
}) {
  const mounted = useMounted();
  const shown = series.filter((entry) => samples.some((sample) => sample[entry.field] !== null));
  const hasPower = samples.some((sample) => sample.power !== null);
  const last = samples[samples.length - 1]?.t ?? 0;
  const ticks = useMemo(() => {
    const step = last > 1800 ? 300 : 120;
    const list: number[] = [];
    for (let t = 0; t <= last; t += step) list.push(t);
    return list;
  }, [last]);
  const topPower = Math.max(1, ...samples.map((sample) => sample.power ?? 0)) * 1.15;
  const axisColour = (axis: "left" | "right") => {
    const onAxis = shown.filter((entry) => entry.axis === axis);
    return onAxis.length === 1 ? onAxis[0].colour : "#6b7280";
  };
  const byName = new Map(shown.map((entry) => [entry.name, entry]));
  if (shown.length === 0) return null;

  return (
    <section className={cn(CARD, "p-5 sm:p-6")}>
      <h3 className={SECTION_TITLE}>{title}</h3>
      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs">
        {shown.map((entry) => {
          const stats = vo2Stats(samples, entry.field);
          if (!stats) return null;
          const show = (value: number) => formatVo2Number(value, entry.decimals, entry.decimals);
          return (
            <div key={entry.field} className="flex flex-wrap gap-x-1.5">
              <dt className="whitespace-nowrap font-medium" style={{ color: entry.colour }}>
                {entry.name}
                {entry.unit ? ` (${entry.unit})` : ""}
              </dt>
              <dd className="tabular-nums text-muted-foreground">
                low {show(stats.min)}, high {show(stats.max)}, average {show(stats.avg)}
              </dd>
            </div>
          );
        })}
      </dl>
      <div
        className="mt-4 h-72"
        role="img"
        aria-label={`${title} during the test: ${shown.map((entry) => entry.name).join(", ")}${hasPower ? " and target power" : ""} against time. The readings table below holds the same numbers.`}
      >
        {mounted && (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={samples} margin={{ top: 16, right: 0, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis
                dataKey="t"
                type="number"
                domain={[0, last]}
                ticks={ticks}
                tickFormatter={(value) => formatVo2Clock(Number(value))}
                tick={{ fontSize: 12 }}
              />
              <YAxis
                yAxisId="left"
                width={44}
                tick={{ fontSize: 12, fill: axisColour("left") }}
                domain={["auto", "auto"]}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                width={40}
                tick={{ fontSize: 12, fill: axisColour("right") }}
                domain={["auto", "auto"]}
                hide={!shown.some((entry) => entry.axis === "right")}
              />
              <YAxis yAxisId="power" hide domain={[0, topPower]} />
              <Tooltip
                labelFormatter={(value) => `At ${formatVo2Clock(Number(value))}`}
                formatter={(value, name) => {
                  const entry = byName.get(String(name));
                  const number = Number(value);
                  if (!entry) return [`${formatVo2Number(number, 0, 0)} W`, name];
                  return [
                    `${formatVo2Number(number, entry.decimals, entry.decimals)}${entry.unit ? ` ${entry.unit}` : ""}`,
                    name,
                  ];
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {hasPower && (
                <Area
                  yAxisId="power"
                  type="stepBefore"
                  dataKey="power"
                  name="Target power"
                  stroke={COLOURS.power}
                  fill={COLOURS.power}
                  fillOpacity={0.25}
                  isAnimationActive={false}
                />
              )}
              {shown.map((entry) => (
                <Line
                  key={entry.field}
                  yAxisId={entry.axis}
                  type="monotone"
                  dataKey={entry.field}
                  name={entry.name}
                  stroke={entry.colour}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
              {marks.map((mark) => (
                <ReferenceLine
                  key={mark.label}
                  yAxisId="left"
                  x={mark.t}
                  stroke="#6b7280"
                  label={{ value: mark.label, position: "top", fontSize: 11, fill: "#4b5563" }}
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}

function LoadChart({
  title,
  axis,
  plot,
  decimals,
}: {
  title: string;
  axis: string;
  plot: NonNullable<ReturnType<typeof vo2LoadPlot>>;
  decimals: number;
}) {
  const mounted = useMounted();
  return (
    <section className={cn(CARD, "p-5 sm:p-6")}>
      <h3 className={SECTION_TITLE}>{title}</h3>
      <div
        className="mt-4 h-64"
        role="img"
        aria-label={`${title}: target power in watts against ${axis}, one point for each reading while the load was rising, with a straight line of best fit.`}
      >
        {mounted && (
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 8, right: 12, bottom: 16, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis
                dataKey="x"
                type="number"
                name={axis}
                domain={["auto", "auto"]}
                tick={{ fontSize: 12 }}
                label={{ value: axis, position: "insideBottom", offset: -8, fontSize: 12, fill: "#6b7280" }}
              />
              <YAxis
                dataKey="power"
                type="number"
                name="Target power"
                unit=" W"
                width={56}
                tick={{ fontSize: 12 }}
                domain={[0, "auto"]}
              />
              <Tooltip
                cursor={{ strokeDasharray: "3 3" }}
                formatter={(value, name) =>
                  name === "Target power"
                    ? [`${formatVo2Number(Number(value), 0, 0)} W`, name]
                    : [formatVo2Number(Number(value), decimals, decimals), name]
                }
              />
              <Scatter data={plot.points} fill="#6366f1" isAnimationActive={false} />
              {plot.fit.length === 2 && (
                <Scatter
                  data={plot.fit}
                  line={{ stroke: "#6366f1", strokeWidth: 2 }}
                  shape={() => <g />}
                  legendType="none"
                  tooltipType="none"
                  isAnimationActive={false}
                />
              )}
            </ScatterChart>
          </ResponsiveContainer>
        )}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Each point is one reading while the load was rising. The line is the straight line of best fit.
      </p>
    </section>
  );
}

const READING_COLUMNS: Array<{ field: Vo2SampleField; label: string; unit: string; decimals: number }> = [
  { field: "power", label: "Target power", unit: "W", decimals: 0 },
  { field: "vo2", label: "VO2", unit: "mL/kg/min", decimals: 1 },
  { field: "hr", label: "Heart rate", unit: "bpm", decimals: 0 },
  { field: "ve", label: "Ventilation", unit: "L/min", decimals: 1 },
  { field: "rf", label: "Breathing rate", unit: "breaths/min", decimals: 1 },
  { field: "tv", label: "Tidal volume", unit: "L", decimals: 2 },
  { field: "eqO2", label: "EqO2", unit: "", decimals: 1 },
  { field: "feO2", label: "FeO2", unit: "%", decimals: 2 },
  { field: "calories", label: "Calories", unit: "kcal/hr", decimals: 0 },
];

function Readings({ report }: { report: Vo2ReportData }) {
  const columns = READING_COLUMNS.filter((column) =>
    report.samples.some((sample) => sample[column.field] !== null)
  );
  const window = report.averagingSeconds;
  return (
    <section className={cn(CARD, "p-5 sm:p-6")}>
      <details>
        <summary className="-my-2.5 cursor-pointer rounded-md py-2.5 text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Readings{window ? `, every ${formatVo2Number(window, 0, 0)} seconds` : ""}
        </summary>
        <WideTable label="Readings through the test" className="mt-3">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={cn(TH, WIDE_TABLE_FIRST_COLUMN, "pl-0 text-left")}>Time</th>
                {columns.map((column, index) => (
                  <th key={column.field} scope="col" className={cn(TH, index === columns.length - 1 && "pr-0")}>
                    {column.label}
                    {column.unit && <span className="block font-normal">({column.unit})</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.samples.map((sample) => (
                <tr key={sample.t} className="border-b border-border/60 last:border-b-0">
                  <th
                    scope="row"
                    className={cn(
                      WIDE_TABLE_FIRST_COLUMN,
                      "py-1.5 pl-0 pr-3 text-left font-normal tabular-nums text-foreground"
                    )}
                  >
                    {formatVo2Clock(sample.t)}
                  </th>
                  {columns.map((column, index) => {
                    const value = sample[column.field];
                    return (
                      <td key={column.field} className={cn(TD, "py-1.5", index === columns.length - 1 && "pr-0")}>
                        {value === null ? "" : formatVo2Number(value, column.decimals, column.decimals)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </WideTable>
      </details>
    </section>
  );
}
