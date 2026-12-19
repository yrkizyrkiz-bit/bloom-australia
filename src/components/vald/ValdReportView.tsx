import { ChevronsUp, Dumbbell, Footprints, Gauge, Hand, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import {
  formatValdAsymmetry,
  formatValdValue,
  valdAsymmetrySide,
  valdBarReach,
  valdChartPosition,
  valdChartSummary,
  valdHasComparisons,
  valdOrdinal,
  valdReadings,
  valdSideLabel,
  valdTileLayout,
} from "@/lib/vald/display";
import type { ValdChart, ValdReading, ValdReportData, ValdSide, ValdTile } from "@/lib/vald/report";

interface ValdReportViewProps {
  report: ValdReportData;
  className?: string;
}

const CARD = "rounded-2xl border border-border bg-card";

/** Left results are blue and right results are orange, as on the provider's report. */
const SIDE_TEXT: Record<ValdSide, string> = { left: "text-sky-700", right: "text-orange-700" };
const SIDE_RING: Record<ValdSide, string> = { left: "border-sky-600", right: "border-orange-500" };
const SIDE_FILL: Record<ValdSide, string> = { left: "bg-sky-600", right: "bg-orange-500" };

/** A plain picture for the kind of test. These are our own icons, not the provider's. */
function iconFor(test: string): LucideIcon {
  if (/grip|squeeze|hand/i.test(test)) return Hand;
  if (/stand|balance|sway/i.test(test)) return Footprints;
  if (/jump|hop|push ?up|plyo|bound/i.test(test)) return ChevronsUp;
  if (/squat|pull|press|hold|isometric|nordic/i.test(test)) return Dumbbell;
  return Gauge;
}

/**
 * The VALD report: the same tiles the provider's PDF prints, in the same order.
 * Each tile is one test and one measure, with its results, percentile, asymmetry and chart.
 */
export function ValdReportView({ report, className }: ValdReportViewProps) {
  return (
    <article className={cn("space-y-4", className)}>
      <header className={cn(CARD, "p-5 sm:p-6")}>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">VALD test report</p>
        <h2 className="mt-1 font-serif text-2xl text-foreground">
          {report.reportDate ? dayKeyLabel(report.reportDate) : "Report date not entered"}
        </h2>
        {report.ageYears !== null && (
          <p className="mt-1 text-sm text-muted-foreground">Age at the report: {report.ageYears} years</p>
        )}
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        {report.tiles.map((tile, index) => (
          <Tile key={`${index}-${tile.test}-${tile.metric}`} tile={tile} />
        ))}
      </div>

      {valdHasComparisons(report.tiles) && (
        <p className="text-xs text-muted-foreground">
          Percentiles and shaded ranges are the ones on the test provider&apos;s report.
        </p>
      )}
    </article>
  );
}

function Tile({ tile }: { tile: ValdTile }) {
  const Icon = iconFor(tile.test);
  const layout = valdTileLayout(tile);
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col p-4 sm:p-5")}>
      <header className="flex items-center gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
          aria-hidden
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-medium leading-snug text-foreground">{tile.test}</h3>
          {tile.metric && <p className="text-sm leading-snug text-muted-foreground">{tile.metric}</p>}
        </div>
      </header>
      <div className="mt-4 flex flex-1 flex-col justify-center">
        {layout === "chart" && tile.chart && <ChartBody tile={tile} chart={tile.chart} />}
        {layout === "sides" && <SidesBody tile={tile} />}
        {layout === "single" && <SingleBody tile={tile} />}
      </div>
    </section>
  );
}

function Unit({ unit, className }: { unit: string | null; className?: string }) {
  return unit ? <span className={cn("ml-1.5 text-muted-foreground", className)}>{unit}</span> : null;
}

/** "Asym. 4.2% Right", as the report prints it. */
function AsymmetryLine({ tile }: { tile: ValdTile }) {
  if (!tile.asymmetry) return null;
  const side = valdAsymmetrySide(tile);
  return (
    <p className="text-sm text-foreground">
      <abbr title="Asymmetry" className="no-underline">
        Asym.
      </abbr>{" "}
      <span className="tabular-nums">{formatValdAsymmetry(tile.asymmetry)}</span>
      {side && <span className={cn("ml-1", SIDE_TEXT[side])}>{valdSideLabel(side)}</span>}
    </p>
  );
}

/** A tile with a chart: the results on the left, the percentiles and the chart on the right. */
function ChartBody({ tile, chart }: { tile: ValdTile; chart: ValdChart }) {
  const readings = valdReadings(tile);
  const sided = readings.some((entry) => entry.side !== null);
  const chips = readings.filter((entry) => entry.reading.percentile !== null);
  return (
    <div className="flex items-stretch gap-4">
      <div className="flex shrink-0 flex-col justify-center gap-3">
        {readings.map(({ side, reading }) => (
          <p key={side ?? "total"}>
            {side && <span className={cn("block text-xs", SIDE_TEXT[side])}>{valdSideLabel(side)}</span>}
            <span className={cn("tabular-nums text-foreground", sided ? "text-xl" : "text-2xl")}>
              {formatValdValue(reading)}
            </span>
            <Unit unit={tile.unit} className={sided ? "text-base" : "text-sm"} />
          </p>
        ))}
        <AsymmetryLine tile={tile} />
      </div>
      <div className="min-w-0 flex-1">
        {chips.length > 0 && (
          <ul className={cn("flex flex-wrap gap-2", sided ? "justify-start pl-9" : "justify-end")}>
            {chips.map(({ side, reading }) => (
              <li
                key={side ?? "total"}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-muted px-2.5 py-1 text-xs font-semibold"
              >
                <span
                  className={cn(
                    "h-2.5 w-2.5 rounded-full border-2 bg-card",
                    side ? SIDE_RING[side] : "border-foreground/70"
                  )}
                  aria-hidden
                />
                <span className={side ? SIDE_TEXT[side] : "text-foreground"}>
                  {side && <span className="sr-only">{valdSideLabel(side)}: </span>}
                  {valdOrdinal(reading.percentile as number)} <abbr title="percentile" className="no-underline">pct.</abbr>
                </span>
              </li>
            ))}
          </ul>
        )}
        <MiniChart tile={tile} chart={chart} />
      </div>
    </div>
  );
}

/** The small chart: the scale, the shaded range and a dot for each result. */
function MiniChart({ tile, chart }: { tile: ValdTile; chart: ValdChart }) {
  const at = (value: number) => `${valdChartPosition(chart, value)}%`;
  const band = chart.band
    ? {
        bottom: valdChartPosition(chart, chart.band.low),
        top: valdChartPosition(chart, chart.band.high),
      }
    : null;
  return (
    <div className="relative mt-2 h-28 py-2" role="img" aria-label={valdChartSummary(tile)}>
      <div className="relative h-full">
        <div className="absolute inset-y-0 left-0 w-8">
          {chart.ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-1 translate-y-1/2 text-[11px] leading-none tabular-nums text-muted-foreground"
              style={{ bottom: at(tick) }}
            >
              {tick}
            </span>
          ))}
        </div>
        <div className="absolute inset-y-0 left-9 right-0 border-b border-l border-border">
          {band && band.top > band.bottom && (
            <span
              className="absolute inset-x-0 border-y border-dotted border-foreground/40 bg-foreground/[0.06]"
              style={{ bottom: `${band.bottom}%`, height: `${band.top - band.bottom}%` }}
            />
          )}
          {chart.ticks.map((tick) => (
            <span
              key={tick}
              className="absolute inset-x-0 border-t border-dashed border-border"
              style={{ bottom: at(tick) }}
            />
          ))}
          {valdReadings(tile).map(({ side, reading }) => (
            <span
              key={side ?? "total"}
              className={cn(
                "absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 bg-card",
                side ? SIDE_RING[side] : "border-foreground/70"
              )}
              style={{ bottom: at(reading.value) }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function BigValue({ reading, unit }: { reading: ValdReading; unit: string | null }) {
  return (
    <p className="mt-1">
      <span className="text-4xl font-light tabular-nums text-foreground">{formatValdValue(reading)}</span>
      <Unit unit={unit} className="text-xl" />
    </p>
  );
}

/** A tile with a left and a right result and no chart: two large numbers over the asymmetry bar. */
function SidesBody({ tile }: { tile: ValdTile }) {
  const side = valdAsymmetrySide(tile);
  const reach = tile.asymmetry ? valdBarReach(tile.asymmetry.percent) / 2 : 0;
  const label = tile.asymmetry ? formatValdAsymmetry(tile.asymmetry) : null;
  return (
    <div>
      <div className="grid grid-cols-2 divide-x divide-border">
        {(["left", "right"] as const).map((name) => {
          const reading = tile[name];
          if (!reading) return <div key={name} />;
          return (
            <div key={name} className={name === "left" ? "pr-3" : "pl-3"}>
              <p className={cn("text-sm", SIDE_TEXT[name])}>{valdSideLabel(name)}</p>
              <BigValue reading={reading} unit={tile.unit} />
            </div>
          );
        })}
      </div>
      {tile.asymmetry && label && (
        <div className="mt-5">
          <p className="sr-only">
            Asymmetry {label}
            {side ? `, ${side} side higher` : ""}
          </p>
          <div className="relative h-4 rounded-sm bg-muted" aria-hidden>
            <span className="absolute inset-y-0 left-1/2 w-px bg-card" />
            {side && (
              <span
                className={cn("absolute inset-y-0", SIDE_FILL[side])}
                style={side === "left" ? { right: "50%", width: `${reach}%` } : { left: "50%", width: `${reach}%` }}
              />
            )}
            <span
              className="absolute top-1/2 -translate-y-1/2 text-[11px] font-semibold leading-none tabular-nums text-foreground"
              style={
                side === "right"
                  ? { left: `calc(50% + ${reach}% + 4px)` }
                  : { right: `calc(50% + ${reach}% + 4px)` }
              }
            >
              {label}
            </span>
          </div>
          <p className="mt-1 text-center text-xs text-muted-foreground" aria-hidden>
            Asymmetry
          </p>
        </div>
      )}
    </div>
  );
}

/** A tile with one result and no chart, or with only one side tested. */
function SingleBody({ tile }: { tile: ValdTile }) {
  return (
    <div className="space-y-3">
      {valdReadings(tile).map(({ side, reading }) => (
        <div key={side ?? "total"}>
          {side && <p className={cn("text-sm", SIDE_TEXT[side])}>{valdSideLabel(side)}</p>}
          <BigValue reading={reading} unit={tile.unit} />
          {reading.percentile !== null && (
            <p className="mt-1 text-xs font-semibold text-foreground">
              {valdOrdinal(reading.percentile)} <abbr title="percentile" className="no-underline">pct.</abbr>
            </p>
          )}
        </div>
      ))}
      <AsymmetryLine tile={tile} />
    </div>
  );
}
