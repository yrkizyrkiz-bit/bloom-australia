"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";
import type { RangeSegment } from "@/lib/biomarkers/status/segments";
import { STATUS_CHART_COLOR } from "@/lib/biomarkers/status/presentation";
import { STATUS_LABEL } from "@/lib/biomarkers/status/vocabulary";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { buildHistoryChart, type MarkerHistoryPoint } from "@/lib/portal/marker-history";
import { formatResultValue } from "@/lib/portal/records";

interface MarkerHistoryChartProps {
  /** Results oldest first. */
  points: readonly MarkerHistoryPoint[];
  segments: readonly RangeSegment[];
  unit?: string;
  /** Marker name, for the chart's description. */
  name: string;
  className?: string;
}

/**
 * A marker's results over time, drawn against its range: status bands
 * behind, thresholds labelled on the left, and a line that takes the colour
 * of the band it is passing through. One result is a single point.
 *
 * The same results are listed as text beside the chart, so nothing here is
 * available only as a picture.
 */
export function MarkerHistoryChart({ points, segments, unit, name, className }: MarkerHistoryChartProps) {
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const chart = buildHistoryChart(points, segments);
  if (!chart) return null;

  const suffix = unit ? ` ${unit}` : "";
  const first = chart.points[0];
  const last = chart.points[chart.points.length - 1];
  const description =
    chart.points.length === 1
      ? `${name}: one result, ${formatResultValue(last.value)}${suffix} on ${dayKeyLabel(last.dateKey)}. This is your baseline.`
      : `${name}: ${chart.points.length} results from ${dayKeyLabel(first.dateKey)} to ${dayKeyLabel(last.dateKey)}. ` +
        `Latest ${formatResultValue(last.value)}${suffix}, ${STATUS_LABEL[last.status].toLowerCase()}. Each result is listed below.`;

  const lineStroke = chart.stops.length > 0 ? `url(#${gradientId})` : STATUS_CHART_COLOR.unclassified;
  // Keep the latest value's label inside the plot.
  const labelAbove = last.y - chart.plot.top > 22;
  const labelAnchor = chart.points.length === 1 ? "middle" : "end";
  const labelX = chart.points.length === 1 ? last.x : Math.min(last.x + 4, chart.plot.right);

  return (
    <svg
      role="img"
      aria-label={description}
      viewBox={`0 0 ${chart.width} ${chart.height}`}
      className={cn("block h-auto w-full", className)}
    >
      <title>{description}</title>
      {chart.stops.length > 0 && (
        <defs>
          <linearGradient
            id={gradientId}
            gradientUnits="userSpaceOnUse"
            x1={0}
            y1={chart.plot.top}
            x2={0}
            y2={chart.plot.bottom}
          >
            {chart.stops.map((stop, index) => (
              <stop key={index} offset={stop.offset} stopColor={STATUS_CHART_COLOR[stop.status]} />
            ))}
          </linearGradient>
        </defs>
      )}

      {chart.bands.map((band, index) => (
        <rect
          key={index}
          x={chart.plot.left}
          y={band.y}
          width={chart.plot.right - chart.plot.left}
          height={band.height}
          fill={STATUS_CHART_COLOR[band.status]}
          opacity={0.1}
        />
      ))}

      {chart.ticks.map((tick) => (
        <g key={tick.value}>
          <line
            x1={chart.plot.left}
            x2={chart.plot.right}
            y1={tick.y}
            y2={tick.y}
            stroke="#94a3b8"
            strokeWidth={1}
            strokeDasharray="3 4"
            opacity={0.7}
          />
          <text
            x={chart.plot.left - 6}
            y={tick.labelY}
            textAnchor="end"
            dominantBaseline="middle"
            fontSize={11}
            fill="#64748b"
            className="tabular-nums"
          >
            {tick.label}
          </text>
        </g>
      ))}

      <line
        x1={chart.plot.left}
        x2={chart.plot.right}
        y1={chart.plot.bottom}
        y2={chart.plot.bottom}
        stroke="#cbd5e1"
        strokeWidth={1}
      />

      {chart.path && (
        <path
          d={chart.path}
          fill="none"
          stroke={lineStroke}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {chart.points.map((point, index) => {
        const isLast = index === chart.points.length - 1;
        return (
          <circle
            key={point.dateKey}
            cx={point.x}
            cy={point.y}
            r={isLast ? 5.5 : 4}
            fill={STATUS_CHART_COLOR[point.status]}
            stroke="#ffffff"
            strokeWidth={2}
          >
            <title>
              {`${dayKeyLabel(point.dateKey)}: ${formatResultValue(point.value)}${suffix}, ${STATUS_LABEL[point.status]}`}
            </title>
          </circle>
        );
      })}

      <text
        x={labelX}
        y={labelAbove ? last.y - 11 : last.y + 18}
        textAnchor={labelAnchor}
        fontSize={12}
        fontWeight={600}
        fill="#0f172a"
        stroke="#ffffff"
        strokeWidth={3}
        paintOrder="stroke"
        className="tabular-nums"
      >
        {formatResultValue(last.value)}
      </text>

      {chart.dates.map((date) => (
        <text
          key={`${date.label}-${date.x}`}
          x={date.x}
          y={chart.height - 8}
          textAnchor={date.anchor}
          fontSize={11}
          fill="#64748b"
        >
          {date.label}
        </text>
      ))}
    </svg>
  );
}
