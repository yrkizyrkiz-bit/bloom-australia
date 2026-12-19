"use client";

import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { DexaReportView } from "@/components/dexa/DexaReportView";
import { ResultStepper } from "@/components/results/ResultStepper";
import { buildDexaTrends } from "@/lib/dexa/report";
import type { DexaScanView } from "@/lib/dexa/service";

interface DexaScansProps {
  /** Newest first. */
  scans: DexaScanView[];
  /** Address of one of a scan's files, for the person viewing. */
  fileHref: (scan: DexaScanView, index: number) => string;
  /** Extra controls for the scan on show, such as removing it. */
  actions?: (scan: DexaScanView) => React.ReactNode;
}

/** A member's DEXA scans: step back and forward between scan dates, and read each report. */
export function DexaScans({ scans, fileHref, actions }: DexaScansProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const found = scans.findIndex((entry) => entry.id === selectedId);
  const index = found >= 0 ? found : 0;
  const scan = scans[index];
  const trends = useMemo(() => buildDexaTrends(scans.map((entry) => entry.report)), [scans]);

  if (!scan) return null;

  // The list runs newest first, so the earlier scan is the next one along.
  const earlier = scans[index + 1] ?? null;
  const later = scans[index - 1] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {scans.length > 1 ? (
          <ResultStepper
            noun="scan"
            label={dayKeyLabel(scan.scanDate)}
            position={scans.length - index}
            total={scans.length}
            onEarlier={earlier ? () => setSelectedId(earlier.id) : null}
            onLater={later ? () => setSelectedId(later.id) : null}
          />
        ) : (
          <span />
        )}
        <div className="flex flex-wrap items-center gap-2">
          {scan.documents.map((document, position) => (
            <a
              key={document.index}
              href={fileHref(scan, document.index)}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Download className="h-4 w-4" aria-hidden />
              {scan.documents.length > 1 ? `Original report ${position + 1}` : "Original report"}
            </a>
          ))}
          {actions?.(scan)}
        </div>
      </div>

      <DexaReportView
        key={scan.id}
        report={scan.report}
        images={scan.images.map((image) => ({
          caption: image.caption,
          src: fileHref(scan, image.index),
        }))}
        trends={trends}
      />
    </div>
  );
}
