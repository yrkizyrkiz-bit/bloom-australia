"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "@/lib/utils";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import {
  WIDE_TABLE_FIRST_COLUMN,
  WIDE_TABLE_FIRST_COLUMN_TINTED,
  WideTable,
} from "@/components/results/WideTable";
import {
  DEXA_GLOSSARY,
  dexaCompositionColumns,
  dexaHeadlines,
  dexaIndexGroups,
  dexaScalePosition,
  formatDexaChange,
  formatDexaNumber,
} from "@/lib/dexa/display";
import {
  DEXA_REGION_LABEL,
  DEXA_SUMMARY_REGIONS,
  type DexaReportData,
  type DexaTrendSeries,
} from "@/lib/dexa/report";

export interface DexaImage {
  caption: string;
  src: string;
}

interface DexaReportViewProps {
  report: DexaReportData;
  images: DexaImage[];
  /** Change between this member's scans. Empty with one scan on file. */
  trends: DexaTrendSeries[];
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
// Slightly smaller type on a phone lets the bone and change tables fit a 360 px screen whole.
const PHONE_TABLE = "w-full text-[13px] max-[359px]:text-xs sm:text-sm";

/** Colours of the fat mass index scale, in the order the report draws its bands. */
const SCALE_BANDS = [
  "bg-sky-300",
  "bg-emerald-400",
  "bg-yellow-300",
  "bg-orange-400",
  "bg-red-400",
  "bg-red-500",
  "bg-red-600",
  "bg-red-700",
];

const CHART_LINES: Record<string, { name: string; colour: string }> = {
  totalMassG: { name: "Total mass", colour: "#1e3a8a" },
  fatFreeG: { name: "Fat free mass", colour: "#16a34a" },
  leanG: { name: "Lean mass", colour: "#0d9488" },
  fatG: { name: "Fat mass", colour: "#dc2626" },
};

/**
 * The DEXA scan report: the same sections the scanner prints, in the same order.
 * Scan details, pictures and indices, the fat mass index scale, composition by region,
 * bone, and change between scans.
 */
export function DexaReportView({ report, images, trends, className }: DexaReportViewProps) {
  const headlines = useMemo(() => dexaHeadlines(report), [report]);
  const indexGroups = useMemo(() => dexaIndexGroups(report), [report]);
  const columns = useMemo(() => dexaCompositionColumns(report), [report]);
  const hasPercentiles = indexGroups.some((group) => group.lines.some((line) => line.percentile));
  // The scale sits under the pictures when there are any, and on its own row when not.
  const fmiScale =
    report.fmiScale && report.indices.fatMassIndex !== null ? (
      <FmiScale scale={report.fmiScale} value={report.indices.fatMassIndex} />
    ) : null;

  return (
    <article className={cn("space-y-6", className)}>
      <header className={cn(CARD, "p-5 sm:p-6")}>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          DEXA scan report
        </p>
        <h2 className="mt-1 font-serif text-2xl text-foreground">
          {report.scanDate ? dayKeyLabel(report.scanDate) : "Scan date not entered"}
        </h2>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
          <Detail label="Scan date" value={report.scanDate ? dayKeyLabel(report.scanDate) : null} />
          <Detail
            label="Age at scan"
            value={report.ageYears !== null ? `${formatDexaNumber(report.ageYears, 0, 1)} years` : null}
          />
          <Detail
            label="Sex"
            value={report.sex === "female" ? "Female" : report.sex === "male" ? "Male" : null}
          />
          <Detail
            label="Height"
            value={report.heightCm !== null ? `${formatDexaNumber(report.heightCm, 0, 1)} cm` : null}
          />
          <Detail
            label="Weight"
            value={report.weightKg !== null ? `${formatDexaNumber(report.weightKg, 0, 1)} kg` : null}
          />
          <Detail label="Analysed" value={report.analysisDate ? dayKeyLabel(report.analysisDate) : null} />
        </dl>
      </header>

      {headlines.length > 0 && (
        <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {headlines.map((card) => (
            <div key={card.id} className={cn(CARD, "p-4")}>
              <p className="text-sm text-muted-foreground">{card.label}</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground sm:text-3xl">
                {card.value}
                <span className="ml-1 text-sm font-normal text-muted-foreground">{card.unit}</span>
              </p>
              {card.detail && <p className="mt-1 text-xs text-muted-foreground">{card.detail}</p>}
              {card.providerNote && (
                <p className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
                  {card.providerNote}
                </p>
              )}
            </div>
          ))}
        </section>
      )}

      {(images.length > 0 || indexGroups.length > 0) && (
        <div className={cn("grid gap-6", images.length > 0 && indexGroups.length > 0 && "lg:grid-cols-2")}>
          {images.length > 0 && (
            <div className="flex min-w-0 flex-col gap-6">
            <section className={cn(CARD, "flex-1 p-5 sm:p-6")}>
              <h3 className={SECTION_TITLE}>Whole body</h3>
              <div className="mt-4 flex items-start justify-center gap-3">
                {images.map((image) => (
                  <figure key={image.caption} className="min-w-0 flex-1 text-center">
                    <img
                      src={image.src}
                      alt={`${image.caption} picture from the scan`}
                      className="mx-auto max-h-[420px] w-auto rounded-lg bg-black object-contain"
                    />
                    <figcaption className="mt-2 text-sm font-medium text-foreground">
                      {image.caption}
                    </figcaption>
                  </figure>
                ))}
              </div>
              {images.some((image) => image.caption === "Composition") && (
                <ColourKey format={report.format} />
              )}
              <p className="mt-3 text-xs text-muted-foreground">Pictures are not for diagnostic use.</p>
            </section>
            {fmiScale}
            </div>
          )}

          {indexGroups.length > 0 && (
            <section className={cn(CARD, "p-5 sm:p-6")}>
              <h3 className={SECTION_TITLE}>Composition indices</h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th scope="col" className={cn(TH, "pl-0 text-left")}>Measure</th>
                      <th scope="col" className={cn(TH, !hasPercentiles && "pr-0")}>Result</th>
                      {hasPercentiles && (
                        <>
                          <th scope="col" className={TH}>
                            <abbr title="Percentile against young normal adults" className="no-underline">YN</abbr>
                          </th>
                          <th scope="col" className={cn(TH, "pr-0")}>
                            <abbr title="Percentile against people of the same age" className="no-underline">AM</abbr>
                          </th>
                        </>
                      )}
                    </tr>
                  </thead>
                  {indexGroups.map((group) => (
                    <tbody key={group.group} className="border-b border-border last:border-b-0">
                      <tr>
                        <th
                          scope="colgroup"
                          colSpan={hasPercentiles ? 4 : 2}
                          className="pb-1 pt-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground"
                        >
                          {group.label}
                        </th>
                      </tr>
                      {group.lines.map((line) => (
                        <tr key={line.key}>
                          <th scope="row" className="py-1.5 pr-3 text-left font-normal text-foreground">
                            {line.label}
                            {line.unit && <span className="text-muted-foreground"> ({line.unit})</span>}
                          </th>
                          <td className={cn(TD, "py-1.5 font-medium", !hasPercentiles && "pr-0")}>
                            {formatDexaNumber(line.value)}
                          </td>
                          {hasPercentiles && (
                            <>
                              <td className={cn(TD, "py-1.5")}>
                                {line.percentile?.youngNormal != null
                                  ? formatDexaNumber(line.percentile.youngNormal, 0, 0)
                                  : ""}
                              </td>
                              <td className={cn(TD, "py-1.5 pr-0")}>
                                {line.percentile?.ageMatched != null
                                  ? formatDexaNumber(line.percentile.ageMatched, 0, 0)
                                  : ""}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              </div>
              {hasPercentiles && (
                <p className="mt-3 text-xs text-muted-foreground">
                  YN is the percentile against young normal adults. AM is the percentile against people
                  of the same age.
                </p>
              )}
            </section>
          )}
        </div>
      )}

      {images.length === 0 && fmiScale}

      {report.composition.length > 0 && (
        <section className={cn(CARD, "p-5 sm:p-6")}>
          <h3 className={SECTION_TITLE}>Body composition</h3>
          <WideTable label="Body composition by region" className="mt-3">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={cn(TH, WIDE_TABLE_FIRST_COLUMN, "pl-0 text-left")}>Region</th>
                  {columns.map((column) => (
                    <th key={column.key} scope="col" className={TH}>
                      {column.label}
                      {column.unit && <span className="block font-normal">({column.unit})</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.composition.map((row) => {
                  const summary = DEXA_SUMMARY_REGIONS.has(row.region);
                  return (
                    <tr
                      key={row.region}
                      className={cn(
                        "border-b border-border/60 last:border-b-0",
                        summary && "bg-muted/40 font-semibold",
                        row.region === "android" && "border-t-2 border-t-border"
                      )}
                    >
                      <th
                        scope="row"
                        className={cn(
                          "whitespace-nowrap py-2 pl-0 pr-3 text-left text-foreground",
                          summary
                            ? cn(WIDE_TABLE_FIRST_COLUMN_TINTED, "font-semibold")
                            : cn(WIDE_TABLE_FIRST_COLUMN, "font-normal")
                        )}
                      >
                        {DEXA_REGION_LABEL[row.region]}
                      </th>
                      {columns.map((column) => {
                        const value = row[column.key];
                        return (
                          <td key={column.key} className={TD}>
                            {value !== null ? formatDexaNumber(value, column.decimals[0], column.decimals[1]) : ""}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </WideTable>
        </section>
      )}

      {report.bone.length > 0 && (
        <section className={cn(CARD, "p-5 sm:p-6")}>
          <h3 className={SECTION_TITLE}>Bone</h3>
          <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <WideTable label="Bone by region">
              <table className={PHONE_TABLE}>
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className={cn(TH, WIDE_TABLE_FIRST_COLUMN, "pl-0 text-left")}>Region</th>
                    <th scope="col" className={TH}>
                      Density<span className="block font-normal">(g/cm²)</span>
                    </th>
                    <th scope="col" className={TH}>
                      Mineral<span className="block font-normal">(g)</span>
                    </th>
                    <th scope="col" className={cn(TH, "pr-0")}>
                      Area<span className="block font-normal">(cm²)</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.bone.map((row) => (
                    <tr
                      key={row.region}
                      className={cn(
                        "border-b border-border/60 last:border-b-0",
                        DEXA_SUMMARY_REGIONS.has(row.region) && "bg-muted/40 font-semibold"
                      )}
                    >
                      <th
                        scope="row"
                        className={cn(
                          // A two-word region wraps on a phone, which leaves room for all three numbers.
                          "py-2 pl-0 pr-1.5 text-left text-foreground sm:whitespace-nowrap sm:pr-3",
                          DEXA_SUMMARY_REGIONS.has(row.region)
                            ? cn(WIDE_TABLE_FIRST_COLUMN_TINTED, "font-semibold")
                            : cn(WIDE_TABLE_FIRST_COLUMN, "font-normal")
                        )}
                      >
                        {DEXA_REGION_LABEL[row.region]}
                      </th>
                      <td className={TD}>{row.bmd !== null ? formatDexaNumber(row.bmd, 3, 3) : ""}</td>
                      <td className={TD}>{row.bmcG !== null ? formatDexaNumber(row.bmcG, 2, 2) : ""}</td>
                      <td className={cn(TD, "pr-0")}>
                        {row.areaCm2 !== null ? formatDexaNumber(row.areaCm2, 2, 2) : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </WideTable>
            <BoneSummary report={report} />
          </div>
        </section>
      )}

      {trends.length > 0 && <Trends trends={trends} />}

      {(report.printed.comments || report.printed.macros) && (
        <section className={cn(CARD, "p-5 sm:p-6")}>
          <h3 className={SECTION_TITLE}>From the provider&apos;s report</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Written by {report.provider || "the scan provider"} at the time of the scan. It is not advice
            from Sanative.
          </p>
          {report.printed.comments && (
            <p className="mt-4 text-sm text-foreground">{report.printed.comments}</p>
          )}
          {report.printed.macros && (
            <div className="mt-4">
              <p className="text-sm font-medium text-foreground">Suggested minimum macronutrient split</p>
              <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Macro label="Protein" unit="g" value={report.printed.macros.proteinG} />
                <Macro label="Carbohydrate" unit="g" value={report.printed.macros.carbohydrateG} />
                <Macro label="Fat" unit="g" value={report.printed.macros.fatG} />
                <Macro label="Energy" unit="kcal/day" value={report.printed.macros.kcalPerDay} />
              </dl>
            </div>
          )}
        </section>
      )}

      <section className={cn(CARD, "p-5 sm:p-6")}>
        <details>
          <summary className="-my-2.5 cursor-pointer rounded-md py-2.5 text-base font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
            What these measures mean
          </summary>
          <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {DEXA_GLOSSARY.map((entry) => (
              <div key={entry.term}>
                <dt className="text-sm font-medium text-foreground">{entry.term}</dt>
                <dd className="mt-0.5 text-sm text-muted-foreground">{entry.meaning}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
    </article>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-foreground">{value ?? "Not on the report"}</dd>
    </div>
  );
}

function Macro({ label, unit, value }: { label: string; unit: string; value: number | null }) {
  return (
    <div className="rounded-xl bg-muted/40 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
        {value !== null ? formatDexaNumber(value, 0, 0) : ""}
        <span className="ml-1 text-xs font-normal text-muted-foreground">{unit}</span>
      </dd>
    </div>
  );
}

/** What the colours in the composition picture stand for, as each scanner draws them. */
function ColourKey({ format }: { format: DexaReportData["format"] }) {
  if (format === "hologic") {
    return (
      <div className="mx-auto mt-4 max-w-xs">
        <div
          className="h-2.5 rounded-full"
          style={{ background: "linear-gradient(to right, #facc15, #f97316, #db2777, #7c3aed, #2563eb, #22d3ee)" }}
          aria-hidden
        />
        <div className="mt-1 flex justify-between text-xs text-muted-foreground">
          <span>Fat</span>
          <span>Lean</span>
          <span>Bone</span>
        </div>
      </div>
    );
  }
  return (
    <div className="mx-auto mt-4 max-w-xs">
      <div
        className="h-2.5 rounded-full"
        style={{ background: "linear-gradient(to right, #1d4ed8, #22d3ee, #22c55e, #facc15, #f97316, #dc2626)" }}
        aria-hidden
      />
      <div className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>0% fat</span>
        <span>100% fat</span>
      </div>
    </div>
  );
}

function FmiScale({ scale, value }: { scale: { stops: number[]; labels: string[] }; value: number }) {
  const first = scale.stops[0];
  const span = scale.stops[scale.stops.length - 1] - first;
  const position = dexaScalePosition(scale.stops, value);
  const band = scale.labels.find(
    (_, index) => value >= scale.stops[index] && (value < scale.stops[index + 1] || index === scale.labels.length - 1)
  );

  return (
    <section className={cn(CARD, "p-5 sm:p-6")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={SECTION_TITLE}>Fat mass index</h3>
        <p className="text-sm text-foreground">
          <span className="text-lg font-semibold tabular-nums">{formatDexaNumber(value, 1, 2)}</span>
          <span className="ml-1 text-muted-foreground">kg/m²</span>
        </p>
      </div>
      <div
        className="mt-8"
        role="img"
        aria-label={`Fat mass index ${formatDexaNumber(value, 1, 2)} on the provider's scale from ${first} to ${first + span}${band ? `, in the band the provider labels ${band}` : ""}`}
      >
        <div className="relative">
          <div className="flex h-7 overflow-hidden rounded-lg">
            {scale.labels.map((label, index) => (
              <div
                key={label}
                className={SCALE_BANDS[Math.min(index, SCALE_BANDS.length - 1)]}
                style={{ width: `${((scale.stops[index + 1] - scale.stops[index]) / span) * 100}%` }}
              />
            ))}
          </div>
          <div
            className="absolute -top-5 flex -translate-x-1/2 flex-col items-center"
            style={{ left: `${position}%` }}
            aria-hidden
          >
            <span className="text-[11px] font-semibold tabular-nums text-foreground">
              {formatDexaNumber(value, 1, 2)}
            </span>
            <span className="h-9 w-0.5 bg-foreground" />
          </div>
        </div>
        <div className="relative mt-1 h-4 text-[11px] tabular-nums text-muted-foreground">
          {scale.stops.map((stop, index) => (
            <span
              key={stop}
              className={cn(
                "absolute",
                index === 0 ? "" : index === scale.stops.length - 1 ? "-translate-x-full" : "-translate-x-1/2"
              )}
              style={{ left: `${((stop - first) / span) * 100}%` }}
            >
              {stop}
            </span>
          ))}
        </div>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {scale.labels.map((label, index) => (
          <li key={label} className="flex items-center gap-1.5">
            <span
              className={cn("h-2.5 w-2.5 rounded-sm", SCALE_BANDS[Math.min(index, SCALE_BANDS.length - 1)])}
              aria-hidden
            />
            {label}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        The scale and its labels are the ones printed on the provider&apos;s report.
      </p>
    </section>
  );
}

function BoneSummary({ report }: { report: DexaReportData }) {
  const { tScore, tScorePercent, zScore, zScorePercent } = report.boneSummary;
  const diagnostic = report.diagnosticBone;
  const diagnosticRows = [
    diagnostic?.spineTScore !== null && diagnostic?.spineTScore !== undefined
      ? { label: "Spine T-score", value: diagnostic.spineTScore }
      : null,
    diagnostic?.spineZScore !== null && diagnostic?.spineZScore !== undefined
      ? { label: "Spine Z-score", value: diagnostic.spineZScore }
      : null,
    diagnostic?.hipLeftTScore !== null && diagnostic?.hipLeftTScore !== undefined
      ? { label: "Left hip T-score", value: diagnostic.hipLeftTScore }
      : null,
    diagnostic?.hipLeftZScore !== null && diagnostic?.hipLeftZScore !== undefined
      ? { label: "Left hip Z-score", value: diagnostic.hipLeftZScore }
      : null,
    diagnostic?.hipRightTScore !== null && diagnostic?.hipRightTScore !== undefined
      ? { label: "Right hip T-score", value: diagnostic.hipRightTScore }
      : null,
    diagnostic?.hipRightZScore !== null && diagnostic?.hipRightZScore !== undefined
      ? { label: "Right hip Z-score", value: diagnostic.hipRightZScore }
      : null,
  ].filter((row): row is { label: string; value: number } => row !== null);
  if (tScore === null && zScore === null && diagnosticRows.length === 0) return null;
  return (
    <div className="self-start rounded-xl bg-muted/40 p-4">
      {diagnosticRows.length > 0 ? (
        <>
          <p className="text-sm font-medium text-foreground">Spine and hip scores</p>
          <dl className="mt-3 space-y-2 text-sm">
            {diagnosticRows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="font-semibold tabular-nums text-foreground">{formatDexaNumber(row.value, 1, 1)}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      {tScore === null && zScore === null ? null : (
      <>
      <p className={`text-sm font-medium text-foreground ${diagnosticRows.length > 0 ? "mt-4" : ""}`}>Whole body result for total</p>
      <dl className="mt-3 space-y-2 text-sm">
        {zScore !== null && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">Z-score</dt>
            <dd className="font-semibold tabular-nums text-foreground">
              {formatDexaNumber(zScore, 1, 1)}
              {zScorePercent !== null && (
                <span className="ml-1 font-normal text-muted-foreground">
                  ({formatDexaNumber(zScorePercent, 0, 0)}%)
                </span>
              )}
            </dd>
          </div>
        )}
        {tScore !== null && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">T-score</dt>
            <dd className="font-semibold tabular-nums text-foreground">
              {formatDexaNumber(tScore, 1, 1)}
              {tScorePercent !== null && (
                <span className="ml-1 font-normal text-muted-foreground">
                  ({formatDexaNumber(tScorePercent, 0, 0)}%)
                </span>
              )}
            </dd>
          </div>
        )}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Bone density from a whole body scan is not for diagnostic use.
      </p>
      </>
      )}
    </div>
  );
}

function Trends({ trends }: { trends: DexaTrendSeries[] }) {
  // The chart measures its box, so it is drawn once the page is in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const chart = useMemo(() => {
    const lines = trends.filter((series) => series.key in CHART_LINES);
    const byDate = new Map<string, Record<string, number | string>>();
    for (const series of lines) {
      for (const row of series.rows) {
        const point = byDate.get(row.scanDate) ?? { date: row.scanDate, label: dayKeyLabel(row.scanDate) };
        point[series.key] = Math.round(row.value / 10) / 100;
        byDate.set(row.scanDate, point);
      }
    }
    const data = [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return { lines, data };
  }, [trends]);

  return (
    // On the narrowest phones the card gives up a little padding, so the four columns fit unscrolled.
    <section className={cn(CARD, "p-5 max-[359px]:p-4 sm:p-6")}>
      <h3 className={SECTION_TITLE}>Change between scans</h3>
      {chart.lines.length > 0 && (
        <div className="mt-4 h-64" role="img" aria-label="Mass in kilograms at each scan. The tables below hold the same numbers.">
          {mounted && (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart.data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis unit=" kg" width={64} tick={{ fontSize: 12 }} domain={["auto", "auto"]} />
              <Tooltip formatter={(value) => `${formatDexaNumber(Number(value), 1, 2)} kg`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {chart.lines.map((series) => (
                <Line
                  key={series.key}
                  type="linear"
                  dataKey={series.key}
                  name={CHART_LINES[series.key].name}
                  stroke={CHART_LINES[series.key].colour}
                  strokeWidth={2}
                  dot={{ r: 4 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
          )}
        </div>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {trends.map((series) => (
          <WideTable key={series.key} label={`${series.label}, change between scans`}>
            <table className={PHONE_TABLE}>
              <caption className="pb-2 text-left text-sm font-medium text-foreground">
                {series.label}
                {series.unit && <span className="font-normal text-muted-foreground"> ({series.unit})</span>}
              </caption>
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={cn(TH, WIDE_TABLE_FIRST_COLUMN, "pl-0 text-left")}>Scan date</th>
                  <th scope="col" className={cn(TH, "hidden sm:table-cell")}>Age</th>
                  <th scope="col" className={TH}>Result</th>
                  <th scope="col" className={TH}>Since previous</th>
                  <th scope="col" className={cn(TH, "pr-0")}>Since first</th>
                </tr>
              </thead>
              <tbody>
                {series.rows.map((row) => (
                  <tr key={row.scanDate} className="border-b border-border/60 last:border-b-0">
                    <th
                      scope="row"
                      className={cn(
                        WIDE_TABLE_FIRST_COLUMN,
                        "whitespace-nowrap py-2 pl-0 pr-1.5 text-left font-normal text-foreground sm:pr-3"
                      )}
                    >
                      {dayKeyLabel(row.scanDate)}
                      {/* On a phone the age sits under the date, which saves a column. */}
                      {row.ageYears !== null && (
                        <span className="block text-xs text-muted-foreground sm:hidden">
                          Age {formatDexaNumber(row.ageYears, 0, 1)}
                        </span>
                      )}
                    </th>
                    <td className={cn(TD, "hidden sm:table-cell")}>
                      {row.ageYears !== null ? formatDexaNumber(row.ageYears, 0, 1) : ""}
                    </td>
                    <td className={cn(TD, "font-medium")}>
                      {formatDexaNumber(row.value, series.decimals, series.decimals)}
                    </td>
                    <td className={TD}>
                      <Change amount={row.changePrevious} percent={row.changePreviousPercent} decimals={series.decimals} />
                    </td>
                    <td className={cn(TD, "pr-0")}>
                      <Change amount={row.changeFirst} percent={row.changeFirstPercent} decimals={series.decimals} first />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </WideTable>
        ))}
      </div>
    </section>
  );
}

function Change({
  amount,
  percent,
  decimals,
  first = false,
}: {
  amount: number | null;
  percent: number | null;
  decimals: number;
  first?: boolean;
}) {
  if (amount === null) {
    return <span className="text-muted-foreground">{first ? "First scan" : ""}</span>;
  }
  return (
    <>
      {formatDexaChange(amount, decimals, decimals)}
      {percent !== null && (
        <span className="block text-xs text-muted-foreground">{formatDexaChange(percent, 1, 1)}%</span>
      )}
    </>
  );
}
