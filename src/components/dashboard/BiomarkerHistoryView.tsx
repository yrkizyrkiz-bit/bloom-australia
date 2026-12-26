"use client";

import { useState, useMemo, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { getBiomarkerById, categoryInfo } from "@/data/biomarkers";
import type { BiomarkerDefinition, BiomarkerResult, BiomarkerStatus } from "@/types";
import { BiomarkerHistoryDialog } from "@/components/dashboard/BiomarkerHistoryDialog";
import { TestComparisonDialog } from "@/components/dashboard/TestComparisonDialog";
import { GeneratedAIReportPanel } from "@/components/dashboard/GeneratedAIReportPanel";
import { MiniChart } from "@/components/dashboard/BiomarkerChart";
import {
  FileText,
  Calendar,
  TrendingUp,
  TrendingDown,
  Minus,
  ArrowUpRight,
  ArrowDownRight,
  ArrowLeftRight,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { combinedTrendStatusTone } from "@/lib/holistic-patient-language";
import { StatusBadge, StatusDot } from "@/components/portal/status/StatusBadge";
import { evaluateMarker, getMarkerDisplayName, STATUS_LABEL } from "@/lib/biomarkers/status";

interface BiomarkerTrendData {
  biomarkerId: string;
  name: string;
  shortName: string;
  unit: string;
  category: string;
  history: Array<{ date: string; value: number; status: string }>;
  trend: "improving" | "stable" | "worsening";
  /** False when there is no earlier result to compare with. */
  hasComparison?: boolean;
  changePercent: number;
  latestValue: number;
  previousValue: number | null;
}

/** A trend needs an earlier result. Older API payloads without the flag infer it from the previous value. */
function hasEarlierResult(biomarker: BiomarkerTrendData): boolean {
  return biomarker.hasComparison ?? biomarker.previousValue !== null;
}

const MOVEMENT_LABEL: Record<BiomarkerTrendData["trend"], string> = {
  improving: "Improved",
  stable: "No change",
  worsening: "Changed",
};

interface TestDateSummary {
  date: string;
  biomarkerCount: number;
  optimal: number;
  normal: number;
  outOfRange: number;
}

interface HistoryApiResponse {
  biomarkers: BiomarkerTrendData[];
  testDates: TestDateSummary[];
  statistics: {
    totalBiomarkers: number;
    improving: number;
    stable: number;
    worsening: number;
    /** Markers with a single result so far. */
    baseline?: number;
    /** True until a second test exists. */
    baselineOnly?: boolean;
    totalTestDates: number;
  };
}

export type HistoryViewSection = "history" | "trends" | "reports";

const ALL_SECTIONS: readonly HistoryViewSection[] = ["history", "trends", "reports"];

const SECTION_GRID_CLASS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
};

interface BiomarkerHistoryViewProps {
  /** When true, omits the page-level heading (e.g. embedded in Biomarkers tabs). */
  embedded?: boolean;
  pageTitle?: string;
  /**
   * Which parts to show. Under Reports, one tab shows the doctor-reviewed
   * reports and the other shows test history and trends. All three when omitted.
   */
  sections?: readonly HistoryViewSection[];
}

export function BiomarkerHistoryView({
  embedded = false,
  pageTitle = "History",
  sections = ALL_SECTIONS,
}: BiomarkerHistoryViewProps) {
  // Keep the usual order and never end up with nothing to show.
  const shownSections = ALL_SECTIONS.filter((section) => sections.includes(section));
  const visibleSections = shownSections.length > 0 ? shownSections : ALL_SECTIONS;
  const showsHistory = visibleSections.includes("history");
  const showsTrends = visibleSections.includes("trends");
  const showsReports = visibleSections.includes("reports");
  const showsResultsTools = showsHistory || showsTrends;
  const introCopy = !showsReports
    ? "See every test on file, how each result is moving, and compare two tests"
    : !showsResultsTools
      ? "Insights on your results, reviewed by your doctor"
      : "View your test history and generate AI-powered health reports";

  const { user } = useAuth();
  const [selectedHistoryBiomarker, setSelectedHistoryBiomarker] = useState<BiomarkerDefinition | null>(null);
  const [showComparisonDialog, setShowComparisonDialog] = useState(false);
  const [expandedTestDates, setExpandedTestDates] = useState<Record<string, boolean>>({});
  const [trendFilter, setTrendFilter] = useState<"all" | "improving" | "stable" | "worsening">("all");
  const [activeTab, setActiveTab] = useState<string>(visibleSections[0]);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [biomarkerData, setBiomarkerData] = useState<BiomarkerTrendData[]>([]);
  const [testDates, setTestDates] = useState<TestDateSummary[]>([]);
  const [statistics, setStatistics] = useState<HistoryApiResponse["statistics"] | null>(null);

  const gender = user?.gender === "female" ? "female" : "male";

  const filteredBiomarkerData = useMemo(() => {
    if (trendFilter === "all") return biomarkerData;
    // A marker with one result is a baseline, not "stable".
    return biomarkerData.filter((b) => hasEarlierResult(b) && b.trend === trendFilter);
  }, [biomarkerData, trendFilter]);

  // With a single test on file there is nothing to compare, so no trend tiles.
  const baselineOnly =
    statistics?.baselineOnly ??
    (biomarkerData.length > 0 && biomarkerData.every((b) => !hasEarlierResult(b)));

  const filteredBiomarkerIds = useMemo(
    () => new Set(filteredBiomarkerData.map((b) => b.biomarkerId)),
    [filteredBiomarkerData]
  );

  const selectTrendFilter = (next: "all" | "improving" | "stable" | "worsening") => {
    setTrendFilter((prev) => (prev === next ? "all" : next));
    if (next !== "all" && showsTrends) setActiveTab("trends");
  };

  const fetchBiomarkerHistory = async () => {
    setIsLoading(true);
    setLoadError(false);

    try {
      const response = await fetch("/api/biomarkers/history?months=24&limit=20");
      if (!response.ok) {
        throw new Error("Failed to fetch biomarker history");
      }

      const data: HistoryApiResponse = await response.json();
      setBiomarkerData(data.biomarkers || []);
      setTestDates(data.testDates || []);
      setStatistics(data.statistics || null);
    } catch (err) {
      console.error("Error fetching biomarker history:", err);
      // Keep anything already on screen; only show the error state when there is nothing to show.
      setLoadError(true);
      toast.error("Failed to load biomarker history");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchBiomarkerHistory();
  }, []);

  const allResults = useMemo((): BiomarkerResult[] => {
    const results: BiomarkerResult[] = [];

    biomarkerData.forEach((biomarker) => {
      biomarker.history.forEach((h, idx) => {
        results.push({
          id: `${biomarker.biomarkerId}_${idx}`,
          biomarkerId: biomarker.biomarkerId,
          value: h.value,
          status: h.status as BiomarkerStatus,
          testedAt: h.date,
        });
      });
    });

    return results.sort(
      (a, b) => new Date(b.testedAt).getTime() - new Date(a.testedAt).getTime()
    );
  }, [biomarkerData]);

  const getResultsForDate = (date: string) => {
    const dateKey = date.slice(0, 10);
    return allResults.filter((r) => {
      if (r.testedAt.slice(0, 10) !== dateKey) return false;
      if (trendFilter === "all") return true;
      return filteredBiomarkerIds.has(r.biomarkerId);
    });
  };

  const getTrendForBiomarker = (biomarkerId: string) => {
    const biomarker = biomarkerData.find((b) => b.biomarkerId === biomarkerId);
    if (!biomarker || biomarker.history.length < 2) return null;

    return {
      direction:
        biomarker.trend === "improving"
          ? "up"
          : biomarker.trend === "worsening"
            ? "down"
            : "stable",
      percentChange: Math.abs(biomarker.changePercent),
      improved:
        biomarker.trend === "improving"
          ? true
          : biomarker.trend === "worsening"
            ? false
            : null,
    };
  };

  const getHistoryForBiomarker = (biomarkerId: string) => {
    const biomarker = biomarkerData.find((b) => b.biomarkerId === biomarkerId);
    if (!biomarker) return [];

    return biomarker.history.map((h) => ({
      id: `${biomarkerId}_${h.date}`,
      biomarkerId,
      value: h.value,
      status: h.status as "optimal" | "normal" | "out_of_range",
      testedAt: h.date,
    }));
  };


  if (!isLoading && biomarkerData.length === 0) {
    return (
      <div className="space-y-6">
        {!embedded && (
          <div>
            <h1 className="text-2xl sm:text-3xl font-serif text-foreground">{pageTitle}</h1>
            <p className="text-muted-foreground mt-1">{introCopy}</p>
          </div>
        )}
        <Card>
          <CardContent className="py-16 text-center">
            <FileText className="w-16 h-16 mx-auto text-muted-foreground/30 mb-4" />
            <h3 className="text-lg font-medium mb-2">
              {loadError ? "We couldn't load your results" : "No Test Results Yet"}
            </h3>
            <p className="text-muted-foreground max-w-md mx-auto">
              {loadError
                ? "Your results are safe. Check your connection and try again."
                : "Once your blood test results are uploaded and processed, they will appear here."}
            </p>
            <Button variant="outline" className="mt-6" onClick={fetchBiomarkerHistory}>
              <RefreshCw className="w-4 h-4 mr-2" />
              {loadError ? "Try again" : "Refresh"}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {!embedded ? (
          <div>
            <h1 className="text-2xl sm:text-3xl font-serif text-foreground">{pageTitle}</h1>
            <p className="text-muted-foreground mt-1">
              {isLoading ? "Loading your biomarker data..." : introCopy}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {isLoading ? "Loading your biomarker data..." : introCopy}
          </p>
        )}
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
          <Button variant="outline" size="icon" onClick={fetchBiomarkerHistory} title="Refresh data" className="shrink-0">
            <RefreshCw className="w-4 h-4" />
          </Button>
          {showsResultsTools && (
            <Button
              variant="outline"
              onClick={() => setShowComparisonDialog(true)}
              disabled={isLoading}
              className="w-full gap-2 sm:w-auto"
            >
              <ArrowLeftRight className="w-4 h-4" />
              Compare Tests
            </Button>
          )}
        </div>
      </div>

      {showsResultsTools && isLoading && !statistics && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4" aria-hidden="true">
          {[0, 1, 2, 3].map((tile) => (
            <Skeleton key={tile} className="h-[88px] w-full rounded-xl" />
          ))}
        </div>
      )}

      {showsResultsTools && statistics && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
          <Card
            role="button"
            tabIndex={0}
            onClick={() => selectTrendFilter("all")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                selectTrendFilter("all");
              }
            }}
            className={`cursor-pointer transition-all hover:shadow-md ${
              trendFilter === "all" ? "ring-2 ring-primary border-primary/40" : ""
            }`}
          >
            <CardContent className="px-3 pt-4 pb-4 text-center sm:pt-6">
              <p className="text-2xl font-bold text-primary sm:text-3xl">{statistics.totalBiomarkers}</p>
              <p className="text-xs text-muted-foreground sm:text-sm">Biomarkers Tracked</p>
            </CardContent>
          </Card>
          {baselineOnly ? (
            <Card className="col-span-1 md:col-span-3">
              <CardContent className="flex h-full flex-col justify-center px-4 pt-4 pb-4 sm:pt-6">
                <p className="text-base font-semibold text-foreground">Baseline set</p>
                <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                  This is your first test on file. After your next test you will see which
                  results have improved, held steady or changed.
                </p>
              </CardContent>
            </Card>
          ) : (
          <>
          <Card
            role="button"
            tabIndex={0}
            onClick={() => selectTrendFilter("improving")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                selectTrendFilter("improving");
              }
            }}
            className={`cursor-pointer transition-all hover:shadow-md ${
              trendFilter === "improving" ? "ring-2 ring-green-500 border-green-500/40" : ""
            }`}
          >
            <CardContent className="px-3 pt-4 pb-4 text-center sm:pt-6">
              <p className="text-2xl font-bold text-green-600 sm:text-3xl">{statistics.improving}</p>
              <p className="text-xs text-muted-foreground sm:text-sm">Improving</p>
            </CardContent>
          </Card>
          <Card
            role="button"
            tabIndex={0}
            onClick={() => selectTrendFilter("stable")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                selectTrendFilter("stable");
              }
            }}
            className={`cursor-pointer transition-all hover:shadow-md ${
              trendFilter === "stable" ? "ring-2 ring-blue-500 border-blue-500/40" : ""
            }`}
          >
            <CardContent className="px-3 pt-4 pb-4 text-center sm:pt-6">
              <p className="text-2xl font-bold text-blue-600 sm:text-3xl">{statistics.stable}</p>
              <p className="text-xs text-muted-foreground sm:text-sm">Stable</p>
            </CardContent>
          </Card>
          <Card
            role="button"
            tabIndex={0}
            onClick={() => selectTrendFilter("worsening")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                selectTrendFilter("worsening");
              }
            }}
            className={`cursor-pointer transition-all hover:shadow-md ${
              trendFilter === "worsening" ? "ring-2 ring-orange-500 border-orange-500/40" : ""
            }`}
          >
            <CardContent className="px-3 pt-4 pb-4 text-center sm:pt-6">
              <p className="text-2xl font-bold text-orange-600 sm:text-3xl">{statistics.worsening}</p>
              <p className="text-xs text-muted-foreground sm:text-sm">Changed</p>
            </CardContent>
          </Card>
          </>
          )}
        </div>
      )}

      {trendFilter !== "all" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <p className="text-muted-foreground">
            Showing{" "}
            <span className="font-medium text-foreground">
              {trendFilter === "improving"
                ? "improving"
                : trendFilter === "worsening"
                  ? "changed"
                  : "stable"}
            </span>{" "}
            biomarkers ({filteredBiomarkerData.length})
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={() => setTrendFilter("all")}>
            Clear filter
          </Button>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList
          className={cn(
            "h-auto w-full gap-1 p-1",
            // One section needs no tab strip; its content is all there is.
            visibleSections.length > 1 ? "grid" : "hidden",
            SECTION_GRID_CLASS[visibleSections.length]
          )}
        >
          {showsHistory && (
          <TabsTrigger value="history" className="px-1.5 py-2 text-[11px] leading-tight sm:px-3 sm:text-sm">
            Test History
          </TabsTrigger>
          )}
          {showsTrends && (
          <TabsTrigger value="trends" className="px-1.5 py-2 text-[11px] leading-tight sm:px-3 sm:text-sm">
            <span className="sm:hidden">Trends</span>
            <span className="hidden sm:inline">Biomarker Trends</span>
          </TabsTrigger>
          )}
          {showsReports && (
          <TabsTrigger
            value="reports"
            className={cn(
              "gap-1 px-1.5 py-2 text-[11px] leading-tight sm:gap-1.5 sm:px-3 sm:text-sm",
              "data-[state=active]:text-[#3a4c2c]"
            )}
          >
            <span className="animate-ai-sparkle" aria-hidden>
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#5c7a52]" />
            </span>
            <span className="sm:hidden">AI Reports</span>
            <span className="hidden sm:inline">AI Powered Reports</span>
          </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="history" className="space-y-6">
          {isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-48 w-full" />
              <Skeleton className="h-48 w-full" />
            </div>
          ) : null}
          {!isLoading && testDates.every((testDate) => getResultsForDate(testDate.date).length === 0) && (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No biomarkers match this filter for your test history.
              </CardContent>
            </Card>
          )}
          {!isLoading && testDates.map((testDate) => {
            const results = getResultsForDate(testDate.date);
            if (results.length === 0) return null;
            const isExpanded = Boolean(expandedTestDates[testDate.date]);
            const visibleResults = isExpanded ? results : results.slice(0, 6);

            return (
              <Card key={testDate.date}>
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                        <Calendar className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <CardTitle className="text-base sm:text-lg">
                          {new Date(testDate.date).toLocaleDateString("en-AU", {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          })}
                        </CardTitle>
                        <p className="text-sm text-muted-foreground">
                          {testDate.biomarkerCount} biomarkers tested
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <span className="mstatus-optimal rounded-full border px-2 py-0.5 text-xs font-medium">
                        {testDate.optimal} {STATUS_LABEL.optimal.toLowerCase()}
                      </span>
                      {testDate.normal > 0 && (
                        <span className="mstatus-suboptimal rounded-full border px-2 py-0.5 text-xs font-medium">
                          {testDate.normal} {STATUS_LABEL.suboptimal.toLowerCase()}
                        </span>
                      )}
                      {testDate.outOfRange > 0 && (
                        <span className="mstatus-out-of-range rounded-full border px-2 py-0.5 text-xs font-medium">
                          {testDate.outOfRange} {STATUS_LABEL.out_of_range.toLowerCase()}
                        </span>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {visibleResults.map((result) => {
                      const biomarker = getBiomarkerById(result.biomarkerId);
                      const trend = getTrendForBiomarker(result.biomarkerId);
                      if (!biomarker) return null;
                      const evaluated = evaluateMarker(result.biomarkerId, result.value, gender);
                      const displayName = getMarkerDisplayName(result.biomarkerId, biomarker);

                      return (
                        <div
                          key={result.id}
                          className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors cursor-pointer"
                          onClick={() => setSelectedHistoryBiomarker(biomarker)}
                        >
                          <div className="flex items-center gap-3">
                            <StatusDot status={evaluated.status} className="h-2 w-2" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium" title={STATUS_LABEL[evaluated.status]}>
                                {displayName.name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {evaluated.value} {evaluated.unit || biomarker.ranges[gender].unit}
                                <span className="sr-only">, {STATUS_LABEL[evaluated.status]}</span>
                              </p>
                            </div>
                          </div>
                          {trend && (
                            <div
                              className={`flex items-center gap-1 text-xs ${
                                trend.improved
                                  ? "text-green-600"
                                  : trend.improved === false
                                    ? "text-red-600"
                                    : "text-muted-foreground"
                              }`}
                            >
                              {trend.direction === "up" ? (
                                <ArrowUpRight className="w-3 h-3" />
                              ) : trend.direction === "down" ? (
                                <ArrowDownRight className="w-3 h-3" />
                              ) : (
                                <Minus className="w-3 h-3" />
                              )}
                              <span>{trend.percentChange}%</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {results.length > 6 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full mt-3"
                      onClick={() =>
                        setExpandedTestDates((prev) => ({
                          ...prev,
                          [testDate.date]: !prev[testDate.date],
                        }))
                      }
                    >
                      {isExpanded
                        ? "Show fewer results"
                        : `View all ${results.length} results`}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="trends" className="space-y-6">
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Biomarker Trends Over Time</CardTitle>
            </CardHeader>
            <CardContent>
              {filteredBiomarkerData.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No biomarkers match this filter.
                </p>
              ) : (
              <div className="space-y-4">
                {filteredBiomarkerData.map((biomarkerTrend) => {
                  const biomarkerDef = getBiomarkerById(biomarkerTrend.biomarkerId);
                  const category = biomarkerDef?.category || biomarkerTrend.category;
                  const categoryColor =
                    categoryInfo[category as keyof typeof categoryInfo]?.color || "#6b7280";
                  const latestHistory = biomarkerTrend.history[biomarkerTrend.history.length - 1];
                  const trendInput = {
                    trend: biomarkerTrend.trend,
                    status: latestHistory?.status,
                    value: biomarkerTrend.latestValue,
                    previousValue: biomarkerTrend.previousValue,
                  };
                  const trendTone = combinedTrendStatusTone(trendInput);
                  const rowHasComparison = hasEarlierResult(biomarkerTrend);
                  // The single status function, from the latest value.
                  const rowStatus = evaluateMarker(
                    biomarkerTrend.biomarkerId,
                    biomarkerTrend.latestValue,
                    gender
                  ).status;

                  return (
                    <div
                      key={biomarkerTrend.biomarkerId}
                      className="flex flex-col gap-3 rounded-lg border p-4 transition-colors hover:border-primary/30 cursor-pointer sm:flex-row sm:items-center sm:justify-between"
                      onClick={() => biomarkerDef && setSelectedHistoryBiomarker(biomarkerDef)}
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className="w-10 h-10 rounded-lg flex items-center justify-center"
                          style={{ backgroundColor: `${categoryColor}20` }}
                        >
                          <span className="text-sm font-medium" style={{ color: categoryColor }}>
                            {biomarkerTrend.shortName.slice(0, 2)}
                          </span>
                        </div>
                        <div>
                          <p className="font-medium">{biomarkerTrend.name}</p>
                          <p className="text-sm text-muted-foreground">
                            Current: {biomarkerTrend.latestValue} {biomarkerTrend.unit}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                        {biomarkerTrend.history.length > 1 && (
                          <div className="h-10 w-24">
                            <MiniChart
                              history={biomarkerTrend.history.map((h) => ({
                                id: h.date,
                                biomarkerId: biomarkerTrend.biomarkerId,
                                value: h.value,
                                status: h.status as "optimal" | "normal" | "out_of_range",
                                testedAt: h.date,
                              }))}
                              color={
                                trendTone === "positive"
                                  ? "#22c55e"
                                  : trendTone === "watch"
                                    ? "#5f7f68"
                                    : trendTone === "alert"
                                      ? "#f97316"
                                      : categoryColor
                              }
                            />
                          </div>
                        )}
                        {/* Movement and status are separate facts, shown separately. */}
                        <span className="inline-flex items-center text-xs text-muted-foreground">
                          {!rowHasComparison ? (
                            "Baseline"
                          ) : (
                            <>
                              {biomarkerTrend.trend === "improving" ? (
                                <TrendingUp className="mr-1 h-3 w-3" />
                              ) : biomarkerTrend.trend === "worsening" ? (
                                <TrendingDown className="mr-1 h-3 w-3" />
                              ) : (
                                <Minus className="mr-1 h-3 w-3" />
                              )}
                              {MOVEMENT_LABEL[biomarkerTrend.trend]}
                            </>
                          )}
                        </span>
                        <StatusBadge status={rowStatus} />
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </CardContent>
          </Card>
          )}
        </TabsContent>

        {showsReports && (
        <TabsContent value="reports" forceMount className="space-y-6 data-[state=inactive]:hidden">
          <GeneratedAIReportPanel />
        </TabsContent>
        )}
      </Tabs>

      <BiomarkerHistoryDialog
        biomarker={selectedHistoryBiomarker}
        history={
          selectedHistoryBiomarker ? getHistoryForBiomarker(selectedHistoryBiomarker.id) : []
        }
        gender={gender}
        open={!!selectedHistoryBiomarker}
        onOpenChange={(open) => !open && setSelectedHistoryBiomarker(null)}
      />

      <TestComparisonDialog
        allResults={allResults}
        testDates={testDates.map((t) => t.date)}
        gender={gender}
        open={showComparisonDialog}
        onOpenChange={setShowComparisonDialog}
      />
    </div>
  );
}
