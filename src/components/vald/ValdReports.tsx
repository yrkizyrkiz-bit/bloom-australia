"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { ResultStepper } from "@/components/results/ResultStepper";
import { ValdReportView } from "@/components/vald/ValdReportView";
import type { ValdReportView as ValdReportEntry } from "@/lib/vald/service";

interface ValdReportsProps {
  /** Newest first. */
  reports: ValdReportEntry[];
  /** Address of a report's original PDF. Leave out where the file is not offered. */
  fileHref?: (report: ValdReportEntry, index: number) => string;
  /** Extra controls for the report on show, such as removing it. */
  actions?: (report: ValdReportEntry) => React.ReactNode;
}

/** A member's VALD reports: step back and forward between report dates, and read each one. */
export function ValdReports({ reports, fileHref, actions }: ValdReportsProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const found = reports.findIndex((entry) => entry.id === selectedId);
  const index = found >= 0 ? found : 0;
  const report = reports[index];
  if (!report) return null;

  // The list runs newest first, so the earlier report is the next one along.
  const earlier = reports[index + 1] ?? null;
  const later = reports[index - 1] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {reports.length > 1 ? (
          <ResultStepper
            noun="report"
            label={dayKeyLabel(report.reportDate)}
            position={reports.length - index}
            total={reports.length}
            onEarlier={earlier ? () => setSelectedId(earlier.id) : null}
            onLater={later ? () => setSelectedId(later.id) : null}
          />
        ) : (
          <span />
        )}
        <div className="flex flex-wrap items-center gap-2">
          {fileHref &&
            report.documents.map((document) => (
              <a
                key={document.index}
                href={fileHref(report, document.index)}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Download className="h-4 w-4" aria-hidden />
                Original report (PDF)
              </a>
            ))}
          {actions?.(report)}
        </div>
      </div>

      <ValdReportView key={report.id} report={report.report} />
    </div>
  );
}
