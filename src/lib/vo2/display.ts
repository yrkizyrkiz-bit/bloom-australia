/**
 * How a VO2 report is laid out on screen: the numbers behind each card, table and chart.
 * Everything here is worked out from the saved test. Nothing is graded by Sanative.
 */
import {
  VO2_ZONES,
  type Vo2ReportData,
  type Vo2Sample,
  type Vo2SampleField,
} from "@/lib/vo2/report";

const MINUS = "\u2212";

/** A number in Australian style, with a true minus sign. */
export function formatVo2Number(value: number, min = 0, max = 1): string {
  const text = new Intl.NumberFormat("en-AU", {
    minimumFractionDigits: min,
    maximumFractionDigits: Math.max(min, max),
  }).format(Math.abs(value));
  return value < 0 && Number(text.replace(/,/g, "")) !== 0 ? `${MINUS}${text}` : text;
}

/** A change with its sign always shown. */
export function formatVo2Change(value: number, min = 0, max = 1): string {
  const text = formatVo2Number(value, min, max);
  if (text.startsWith(MINUS)) return text;
  return Number(text.replace(/,/g, "")) === 0 ? text : `+${text}`;
}

/** Seconds as m:ss, or h:mm:ss past an hour. */
export function formatVo2Clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** "10:30:25" as "10:30 am". */
export function formatVo2StartTime(time: string | null): string | null {
  const match = time ? /^(\d{2}):(\d{2})/.exec(time) : null;
  if (!match) return null;
  const hour = Number(match[1]);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${match[2]} ${hour < 12 ? "am" : "pm"}`;
}

export interface Vo2Metric {
  key: keyof Vo2ReportData["maximal"];
  label: string;
  unit: string;
  decimals: number;
  value: number;
  /** Change from the member's test before this one. Null with no earlier test. */
  change: number | null;
}

const METRICS: Array<Pick<Vo2Metric, "key" | "label" | "unit" | "decimals">> = [
  { key: "vo2", label: "VO2 max", unit: "mL/kg/min", decimals: 1 },
  { key: "powerW", label: "Power", unit: "W", decimals: 0 },
  { key: "heartRate", label: "Heart rate", unit: "bpm", decimals: 0 },
  { key: "ventilation", label: "Ventilation", unit: "L/min", decimals: 0 },
  { key: "tidalVolume", label: "Tidal volume", unit: "L", decimals: 1 },
  { key: "breathingRate", label: "Breathing rate", unit: "breaths/min", decimals: 0 },
];

/** The headline cards, in the order the analyser's report prints them. */
export function vo2Metrics(report: Vo2ReportData, previous: Vo2ReportData | null = null): Vo2Metric[] {
  return METRICS.flatMap((metric) => {
    const value = report.maximal[metric.key];
    if (value === null) return [];
    const before = previous?.maximal[metric.key] ?? null;
    return [{ ...metric, value, change: before === null ? null : value - before }];
  });
}

export interface Vo2ZoneRow {
  zone: number;
  name: string;
  heartRate: string | null;
  calories: string | null;
  power: string | null;
}

function band(edges: readonly number[], index: number): string | null {
  if (edges.length !== VO2_ZONES.length - 1) return null;
  const low = index === 0 ? null : edges[index - 1];
  const high = index === edges.length ? null : edges[index];
  if (low === null && high !== null) return high === 0 ? "0" : `Up to ${formatVo2Number(high, 0, 0)}`;
  if (low !== null && high === null) return `${formatVo2Number(low, 0, 0)} and over`;
  if (low === null || high === null) return null;
  return low === high ? formatVo2Number(low, 0, 0) : `${formatVo2Number(low, 0, 0)} to ${formatVo2Number(high, 0, 0)}`;
}

/** Each training zone with the range it covers, read from the edges between zones. */
export function vo2ZoneRows(report: Vo2ReportData): Vo2ZoneRow[] {
  const { zones } = report;
  if (zones.heartRate.length === 0 && zones.caloriesPerHour.length === 0 && zones.powerW.length === 0) return [];
  return VO2_ZONES.map((name, index) => ({
    zone: index + 1,
    name,
    heartRate: band(zones.heartRate, index),
    calories: band(zones.caloriesPerHour, index),
    power: band(zones.powerW, index),
  }));
}

/**
 * The comparison scale as the analyser's report draws it: six bands, each starting at a
 * percentile and taking a share of the bar's width.
 */
export const VO2_PERCENTILE_BANDS = [
  { label: "Very poor", from: 0, width: 30 },
  { label: "Poor", from: 20, width: 11 },
  { label: "Fair", from: 40, width: 12 },
  { label: "Good", from: 60, width: 13 },
  { label: "Excellent", from: 80, width: 18 },
  { label: "Superior", from: 95, width: 16 },
] as const;

/** Where a percentile sits along the bar, 0 to 100. */
export function vo2PercentilePosition(percentile: number): number {
  const value = Math.min(100, Math.max(0, percentile));
  let left = 0;
  for (let index = 0; index < VO2_PERCENTILE_BANDS.length; index++) {
    const current = VO2_PERCENTILE_BANDS[index];
    const until = VO2_PERCENTILE_BANDS[index + 1]?.from ?? 100;
    if (value <= until || index === VO2_PERCENTILE_BANDS.length - 1) {
      return left + ((value - current.from) / (until - current.from)) * current.width;
    }
    left += current.width;
  }
  return 100;
}

/** The band of the report's scale a percentile falls in. */
export function vo2PercentileBand(percentile: number): string {
  let label: string = VO2_PERCENTILE_BANDS[0].label;
  for (const entry of VO2_PERCENTILE_BANDS) if (percentile >= entry.from) label = entry.label;
  return label;
}

export interface Vo2Stats {
  min: number;
  max: number;
  avg: number;
}

/** Lowest, highest and mean of one reading across the test. Null with no readings. */
export function vo2Stats(samples: readonly Vo2Sample[], field: Vo2SampleField): Vo2Stats | null {
  const values = samples.flatMap((entry) => (entry[field] === null ? [] : [entry[field] as number]));
  if (values.length === 0) return null;
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    avg: values.reduce((sum, value) => sum + value, 0) / values.length,
  };
}

/**
 * When VO2 max was reached: the end of the one-minute stretch with the highest average oxygen use.
 * That is how the analyser defines VO2 max.
 */
export function vo2PeakTime(report: Vo2ReportData): number | null {
  const { samples } = report;
  const span = Math.max(1, Math.round(60 / (report.averagingSeconds || 30)));
  let best: { t: number; value: number } | null = null;
  for (let end = span - 1; end < samples.length; end++) {
    const window = samples.slice(end - span + 1, end + 1);
    if (window.some((entry) => entry.vo2 === null)) continue;
    const value = window.reduce((sum, entry) => sum + (entry.vo2 as number), 0) / span;
    if (!best || value > best.value) best = { t: samples[end].t, value };
  }
  return best ? best.t : null;
}

/**
 * When heart rate climbed through a threshold's heart rate for the last time before VO2 max.
 * Used to mark the threshold on the time charts. Null when heart rate never crossed it.
 */
export function vo2ThresholdTime(report: Vo2ReportData, heartRate: number | null): number | null {
  if (heartRate === null) return null;
  const peak = vo2PeakTime(report);
  let found: number | null = null;
  for (let index = 1; index < report.samples.length; index++) {
    const before = report.samples[index - 1];
    const after = report.samples[index];
    if (peak !== null && after.t > peak) break;
    if (before.hr === null || after.hr === null) continue;
    if (before.hr < heartRate && after.hr >= heartRate) {
      const share = (heartRate - before.hr) / (after.hr - before.hr);
      found = before.t + share * (after.t - before.t);
    }
  }
  return found;
}

export interface Vo2LoadPlot {
  points: Array<{ x: number; power: number }>;
  /** The straight line of best fit through the points, as its two ends. */
  fit: Array<{ x: number; power: number }>;
}

/**
 * Power against heart rate or oxygen use while the load was rising: from the first step up
 * to the highest power. Each point is one averaged reading.
 */
export function vo2LoadPlot(report: Vo2ReportData, field: "hr" | "vo2"): Vo2LoadPlot | null {
  const { samples } = report;
  const first = samples.find((entry) => entry.power !== null)?.power ?? null;
  if (first === null) return null;
  const start = samples.findIndex((entry) => entry.power !== null && entry.power > first + 1);
  if (start < 0) return null;
  let top = start;
  for (let index = start; index < samples.length; index++) {
    if ((samples[index].power ?? 0) > (samples[top].power ?? 0)) top = index;
  }
  const points = samples.slice(start, top + 1).flatMap((entry) => {
    const x = entry[field];
    return x === null || entry.power === null ? [] : [{ x, power: entry.power }];
  });
  if (points.length < 3) return null;

  const n = points.length;
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / n;
  const meanY = points.reduce((sum, point) => sum + point.power, 0) / n;
  const spread = points.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  if (spread === 0) return { points, fit: [] };
  const slope = points.reduce((sum, point) => sum + (point.x - meanX) * (point.power - meanY), 0) / spread;
  const at = (x: number) => ({ x, power: Math.round((meanY + slope * (x - meanX)) * 10) / 10 });
  const xs = points.map((point) => point.x);
  return { points, fit: [at(Math.min(...xs)), at(Math.max(...xs))] };
}

export const VO2_GLOSSARY: Array<{ term: string; meaning: string }> = [
  {
    term: "VO2 max",
    meaning:
      "The most oxygen your body used in a minute during the test, for each kilogram of body weight. It is a measure of how well your heart, lungs and muscles work together.",
  },
  {
    term: "Ventilatory thresholds",
    meaning:
      "Points in the test where your breathing changed pace. VT1 is where breathing starts to rise faster than oxygen use. VT2 is the hardest effort you could hold at a steady level. A threshold is not always found.",
  },
  {
    term: "Training zones",
    meaning:
      "Five bands of effort, from warm up to maximal. They are set from your thresholds. When a threshold was not found, they are set from how your oxygen use, heart rate and power rose together.",
  },
  {
    term: "Ventilation",
    meaning: "The volume of air you breathed in a minute.",
  },
  {
    term: "Tidal volume",
    meaning: "The volume of air in one breath.",
  },
  {
    term: "Breathing rate",
    meaning: "The number of breaths you took in a minute.",
  },
  {
    term: "EqO2",
    meaning: "The litres of air you breathed for each litre of oxygen your body used.",
  },
  {
    term: "FeO2",
    meaning: "The share of oxygen left in the air you breathed out.",
  },
];

/** How the numbers on the report are worked out, in plain words. */
export function vo2Method(report: Vo2ReportData): string[] {
  const window = report.averagingSeconds;
  return [
    "VO2 max is the highest one-minute average of your oxygen use during the test.",
    "Power, heart rate, ventilation, tidal volume and breathing rate are read at the moment of VO2 max.",
    window
      ? `The charts and the low, high and average numbers use ${formatVo2Number(window, 0, 0)}-second averages, so they can sit a little under the peaks.`
      : "The charts and the low, high and average numbers use averaged readings, so they can sit a little under the peaks.",
    "The threshold line on each chart is drawn where your heart rate passed the threshold's heart rate.",
  ];
}
