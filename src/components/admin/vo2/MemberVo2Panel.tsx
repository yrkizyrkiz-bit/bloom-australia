"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, FileUp, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Vo2Tests } from "@/components/vo2/Vo2Tests";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import type { Vo2TestView } from "@/lib/vo2/service";

interface MemberVo2PanelProps {
  userId: string;
  /** Changes when a test is imported elsewhere on the page, so the list reloads. */
  refreshKey: number;
  onImport: () => void;
}

/** The VO2 tab on a member's record: their tests, as the member sees them, and the import button. */
export function MemberVo2Panel({ userId, refreshKey, onImport }: MemberVo2PanelProps) {
  const [tests, setTests] = useState<Vo2TestView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [publishing, setPublishing] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch(`/api/admin/vo2/${encodeURIComponent(userId)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("load failed");
      const body = (await response.json()) as { tests?: Vo2TestView[] };
      setTests(body.tests ?? []);
    } catch {
      setFailed(true);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const publish = async (test: Vo2TestView) => {
    if (publishing || removing) return;
    setPublishing(test.id);
    try {
      const response = await fetch(
        `/api/admin/vo2/${encodeURIComponent(userId)}/${encodeURIComponent(test.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "publish" }),
        }
      );
      if (!response.ok) throw new Error("publish failed");
      toast.success("VO2 results published to the member");
      await load();
    } catch {
      toast.error("We could not publish that test");
    } finally {
      setPublishing(null);
    }
  };

  const remove = async (test: Vo2TestView) => {
    if (removing) return;
    const sure = window.confirm(
      `Remove the VO2 max test from ${dayKeyLabel(test.testDate)}? The member will no longer see it.`
    );
    if (!sure) return;
    setRemoving(test.id);
    try {
      const response = await fetch(
        `/api/admin/vo2/${encodeURIComponent(userId)}/${encodeURIComponent(test.id)}`,
        { method: "DELETE" }
      );
      if (!response.ok) throw new Error("remove failed");
      toast.success("VO2 max test removed");
      await load();
    } catch {
      toast.error("We could not remove that test");
    } finally {
      setRemoving(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Activity className="h-5 w-5" />
            VO2
          </CardTitle>
          <CardDescription>
            Import the analyser files and check the numbers, then publish. After publish, the member sees
            the numbers under Results, VO2, and the report under Insights.
          </CardDescription>
        </div>
        <Button type="button" onClick={onImport} className="gap-2">
          <FileUp className="h-4 w-4" />
          Import VO2
        </Button>
      </CardHeader>
      <CardContent>
        {failed ? (
          <div className="py-8 text-center">
            <p className="text-sm text-muted-foreground">We could not load this member&apos;s VO2 max tests.</p>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        ) : tests === null ? (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Loading VO2 max tests
          </p>
        ) : tests.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No VO2 max tests yet. Import one from the analyser&apos;s Details.txt and DataAverage.xlsx.
          </p>
        ) : (
          <Vo2Tests
            tests={tests}
            fileHref={(test, index) =>
              `/api/admin/vo2/${encodeURIComponent(userId)}/${encodeURIComponent(test.id)}/files/${index}`
            }
            actions={(test) => (
              <>
                <p className="w-full text-sm text-muted-foreground">
                  {test.state === "published"
                    ? "Published. Results are under Results, VO2, and the report is under Insights."
                    : "Numbers saved. Not published yet."}
                </p>
                {test.state !== "published" && (
                  <Button
                    type="button"
                    className="h-10 gap-2 rounded-full"
                    disabled={publishing !== null || removing !== null}
                    onClick={() => void publish(test)}
                  >
                    {publishing === test.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                    Publish to member
                  </Button>
                )}
              <Button
                type="button"
                variant="outline"
                className="h-10 gap-2 rounded-full text-red-700 hover:bg-red-50 hover:text-red-800"
                disabled={removing !== null || publishing !== null}
                onClick={() => void remove(test)}
              >
                {removing === test.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Trash2 className="h-4 w-4" aria-hidden />
                )}
                Remove test
              </Button>
              </>
            )}
          />
        )}
      </CardContent>
    </Card>
  );
}
