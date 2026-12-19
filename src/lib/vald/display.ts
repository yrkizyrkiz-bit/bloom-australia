/**
 * How a VALD report is laid out on screen: the text and positions behind each tile.
 * Everything here comes from what the provider's report printed. Nothing is graded by Sanative.
 */
import type { ValdAsymmetry, ValdChart, ValdReading, ValdSide, ValdTile } from "@/lib/vald/report";

/** A result with the decimal places the report printed, and no thousands separator, as the report has it. */
export function formatValdValue(reading: ValdReading): string {
  return reading.value.toFixed(reading.decimals);
}

export function formatValdAsymmetry(asymmetry: ValdAsymmetry): string {
  return `${asymmetry.percent.toFixed(asymmetry.decimals)}%`;
}

/** 1st, 2nd, 3rd, 11th, 79th. */
export function valdOrdinal(value: number): string {
  const whole = Math.round(value);
  const tens = whole % 100;
  if (tens >= 11 && tens <= 13) return `${whole}th`;
  const suffix = ["th", "st", "nd", "rd"][whole % 10] ?? "th";
  return `${whole}${suffix}`;
}

export function valdSideLabel(side: ValdSide): string {
  return side === "left" ? "Left" : "Right";
}

/**
 * The side an asymmetry leans to: the side the report names, or, when it only draws a bar,
 * the side with the higher result.
 */
export function valdAsymmetrySide(tile: ValdTile): ValdSide | null {
  if (!tile.asymmetry) return null;
  if (tile.asymmetry.side) return tile.asymmetry.side;
  if (!tile.left || !tile.right || tile.left.value === tile.right.value) return null;
  return tile.left.value > tile.right.value ? "left" : "right";
}

/** How a tile is laid out: with its chart, as two large side-by-side results, or as one large result. */
export function valdTileLayout(tile: ValdTile): "chart" | "sides" | "single" {
  if (tile.chart) return "chart";
  return tile.left && tile.right ? "sides" : "single";
}

/**
 * How far the asymmetry bar reaches from the middle, as a share of one half of the bar.
 * A small asymmetry still gets a bar wide enough to see.
 */
export function valdBarReach(percent: number): number {
  return Math.min(100, Math.max(4, percent));
}

/** Where a value sits up a chart's scale, 0 at the bottom to 100 at the top. */
export function valdChartPosition(chart: ValdChart, value: number): number {
  const share = ((value - chart.min) / (chart.max - chart.min)) * 100;
  return Math.min(100, Math.max(0, share));
}

/** Whether a result sits under, in or over the shaded range the report draws. */
export function valdBandPlace(chart: ValdChart | null, value: number): "below" | "inside" | "above" | null {
  if (!chart?.band) return null;
  if (value < chart.band.low) return "below";
  return value > chart.band.high ? "above" : "inside";
}

const PLACE_TEXT = {
  below: "below the shaded range",
  inside: "inside the shaded range",
  above: "above the shaded range",
} as const;

/** The results on a tile, in the order the report prints them. */
export function valdReadings(tile: ValdTile): Array<{ side: ValdSide | null; reading: ValdReading }> {
  const list: Array<{ side: ValdSide | null; reading: ValdReading }> = [];
  if (tile.left) list.push({ side: "left", reading: tile.left });
  if (tile.right) list.push({ side: "right", reading: tile.right });
  if (tile.total) list.push({ side: null, reading: tile.total });
  return list;
}

/** A tile's chart in words, for people who cannot see it. */
export function valdChartSummary(tile: ValdTile): string {
  const unit = tile.unit ? ` ${tile.unit}` : "";
  const parts = valdReadings(tile).map(({ side, reading }) => {
    const place = valdBandPlace(tile.chart, reading.value);
    const who = side ? `${valdSideLabel(side)} ` : "";
    const percentile = reading.percentile !== null ? `, ${valdOrdinal(reading.percentile)} percentile` : "";
    return `${who}${formatValdValue(reading)}${unit}${percentile}${place ? `, ${PLACE_TEXT[place]}` : ""}`;
  });
  return `Chart of ${tile.test}, ${tile.metric}. ${parts.join(". ")}.`;
}

/** True when the report shows a percentile or a shaded range anywhere. */
export function valdHasComparisons(tiles: readonly ValdTile[]): boolean {
  return tiles.some(
    (tile) =>
      tile.chart?.band != null || valdReadings(tile).some(({ reading }) => reading.percentile !== null)
  );
}
