"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { formatVo2StartTime } from "@/lib/vo2/display";
import { ResultStepper } from "@/components/results/ResultStepper";
import { Vo2ReportView } from "@/components/vo2/Vo2ReportView";
import type { Vo2TestView } from "@/lib/vo2/service";

interface Vo2TestsProps {
  /** Newest first. */
  tests: Vo2TestView[];
  /** Address of one of a test's original files. Leave out where the files are not offered. */
  fileHref?: (test: Vo2TestView, index: number) => string;
  /** Extra controls for the test on show, such as removing it. */
  actions?: (test: Vo2TestView) => React.ReactNode;
}

/** A member's VO2 max tests: step back and forward between test dates, and read each report. */
export function Vo2Tests({ tests, fileHref, actions }: Vo2TestsProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const found = tests.findIndex((entry) => entry.id === selectedId);
  const index = found >= 0 ? found : 0;
  const test = tests[index];
  if (!test) return null;

  // The list runs newest first, so the earlier test is the next one along.
  const earlier = tests[index + 1] ?? null;
  const later = tests[index - 1] ?? null;
  const sameDay = tests.filter((entry) => entry.testDate === test.testDate).length > 1;
  const startTime = sameDay ? formatVo2StartTime(test.report.startTime) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {tests.length > 1 ? (
          <ResultStepper
            noun="test"
            label={`${dayKeyLabel(test.testDate)}${startTime ? `, ${startTime}` : ""}`}
            position={tests.length - index}
            total={tests.length}
            onEarlier={earlier ? () => setSelectedId(earlier.id) : null}
            onLater={later ? () => setSelectedId(later.id) : null}
          />
        ) : (
          <span />
        )}
        <div className="flex flex-wrap items-center gap-2">
          {fileHref &&
            test.documents.map((document) => (
              <a
                key={document.index}
                href={fileHref(test, document.index)}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Download className="h-4 w-4" aria-hidden />
                {document.fileName}
              </a>
            ))}
          {actions?.(test)}
        </div>
      </div>

      <Vo2ReportView key={test.id} report={test.report} previous={earlier?.report ?? null} />
    </div>
  );
}
