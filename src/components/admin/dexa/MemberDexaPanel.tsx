"use client";

import { useCallback, useEffect, useState } from "react";
import { Bone, FileText, FileUp, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DexaMemberNarrativeSheet } from "@/components/admin/dexa/DexaMemberNarrativeSheet";
import { DexaPrepareSheet } from "@/components/admin/dexa/DexaPrepareSheet";
import { DexaScans } from "@/components/dexa/DexaScans";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import type { DexaScanView } from "@/lib/dexa/service";
import type { DexaSpecAnalysis } from "@/lib/dexa/spec-types";

interface MemberDexaPanelProps {
  userId: string;
  /** Changes when a scan is imported elsewhere on the page, so the list reloads. */
  refreshKey: number;
  onImport: () => void;
}

/** The DEXA tab on a member's record: their scans, as the member sees them, and the import button. */
export function MemberDexaPanel({ userId, refreshKey, onImport }: MemberDexaPanelProps) {
  const [scans, setScans] = useState<DexaScanView[] | null>(null);
  const [analyses, setAnalyses] = useState<Record<string, DexaSpecAnalysis | null>>({});
  const [failed, setFailed] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [narrativeScan, setNarrativeScan] = useState<DexaScanView | null>(null);
  const [narrativeOpen, setNarrativeOpen] = useState(false);
  const [prepareScan, setPrepareScan] = useState<DexaScanView | null>(null);
  const [prepareOpen, setPrepareOpen] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch(`/api/admin/dexa/${encodeURIComponent(userId)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("load failed");
      const body = (await response.json()) as {
        scans?: DexaScanView[];
        analyses?: Record<string, DexaSpecAnalysis | null>;
      };
      setScans(body.scans ?? []);
      setAnalyses(body.analyses ?? {});
    } catch {
      setFailed(true);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const remove = async (scan: DexaScanView) => {
    if (removing) return;
    const sure = window.confirm(
      `Remove the DEXA scan from ${dayKeyLabel(scan.scanDate)}? The member will no longer see it.`
    );
    if (!sure) return;
    setRemoving(scan.id);
    try {
      const response = await fetch(
        `/api/admin/dexa/${encodeURIComponent(userId)}/${encodeURIComponent(scan.id)}`,
        { method: "DELETE" }
      );
      if (!response.ok) throw new Error("remove failed");
      toast.success("DEXA scan removed");
      await load();
    } catch {
      toast.error("We could not remove that scan");
    } finally {
      setRemoving(null);
    }
  };

  const analysis = narrativeScan ? analyses[narrativeScan.id] ?? null : null;
  const prepareCurrent = scans?.find((entry) => entry.id === prepareScan?.id) ?? prepareScan;
  const storedPrepareAnalysis =
    prepareCurrent?.analysis && typeof prepareCurrent.analysis === "object"
      ? (prepareCurrent.analysis as DexaSpecAnalysis)
      : null;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Bone className="h-5 w-5" />
            DEXA
          </CardTitle>
          <CardDescription>
            Import the scan numbers first. Then prepare the written report, edit it, and publish it. After
            publish, the member sees the numbers under Results, DEXA, and the written report under Insights.
          </CardDescription>
        </div>
        <Button type="button" onClick={onImport} className="gap-2">
          <FileUp className="h-4 w-4" />
          Import DEXA
        </Button>
      </CardHeader>
      <CardContent>
        {failed ? (
          <div className="py-8 text-center">
            <p className="text-sm text-muted-foreground">We could not load this member&apos;s DEXA scans.</p>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        ) : scans === null ? (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Loading DEXA scans
          </p>
        ) : scans.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No DEXA scans yet. Import one from the provider&apos;s report PDF.
          </p>
        ) : (
          <DexaScans
            scans={scans}
            fileHref={(scan, index) =>
              `/api/admin/dexa/${encodeURIComponent(userId)}/${encodeURIComponent(scan.id)}/files/${index}`
            }
            actions={(scan) => (
              <>
                <p className="w-full text-sm text-muted-foreground">
                  {scan.state === "published"
                    ? "Published to the member"
                    : scan.state === "drafted"
                      ? "Numbers saved. Written report prepared, not published."
                      : "Numbers saved. Written report not prepared yet."}
                </p>
                {scan.state !== "published" && (
                  <Button
                    type="button"
                    className="h-10 gap-2 rounded-full"
                    onClick={() => {
                      setPrepareScan(scan);
                      setPrepareOpen(true);
                    }}
                  >
                    {scan.state === "drafted" ? "Review report" : "Prepare report"}
                  </Button>
                )}
                {(scan.state === "published" || scan.state === "drafted") && (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 gap-2 rounded-full"
                    onClick={() => {
                      setNarrativeScan(scan);
                      setNarrativeOpen(true);
                    }}
                  >
                    <FileText className="h-4 w-4" aria-hidden />
                    View member report
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 gap-2 rounded-full text-red-700 hover:bg-red-50 hover:text-red-800"
                  disabled={removing !== null}
                  onClick={() => void remove(scan)}
                >
                  {removing === scan.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Trash2 className="h-4 w-4" aria-hidden />
                  )}
                  Remove scan
                </Button>
              </>
            )}
          />
        )}
      </CardContent>
      <DexaMemberNarrativeSheet
        open={narrativeOpen}
        onOpenChange={setNarrativeOpen}
        scanDate={narrativeScan?.scanDate ?? ""}
        published={narrativeScan?.state === "published"}
        analysis={analysis}
      />
      <DexaPrepareSheet
        userId={userId}
        scan={prepareCurrent}
        analysis={storedPrepareAnalysis?.narrative ? storedPrepareAnalysis : null}
        open={prepareOpen}
        onOpenChange={setPrepareOpen}
        onChanged={() => void load()}
      />
    </Card>
  );
}
