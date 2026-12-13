"use client";

import { Suspense, useCallback, useState, useMemo, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useBiomarkerResults } from "@/hooks/useApi";
import { BiomarkerCard } from "@/components/dashboard/BiomarkerCard";
import { BiomarkerListRow } from "@/components/dashboard/BiomarkerListRow";
import { BiomarkerDetailDialog } from "@/components/dashboard/BiomarkerDetailDialog";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { biomarkerDefinitions, getBiomarkerById, categoryInfo } from "@/data/biomarkers";
import {
  bloodPanelConfig,
  bloodPanelCategoryInfo,
  getBiomarkerFromPanel,
  type BloodPanelCategoryKey,
  type BloodPanelBiomarker,
  type Gender
} from "@/data/bloodPanelConfig";
import { useBiomarkerSummary } from "@/contexts/BiomarkerSummaryProvider";
import { BiomarkerGridSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { useMarkerParam } from "@/components/portal/shell/useMarkerParam";
import { parseMarkerParam } from "@/lib/portal/marker-link";
import {
  evaluateMarker,
  NOT_TESTED_LABEL,
  STATUS_LABEL,
  type MemberStatus,
} from "@/lib/biomarkers/status";
import type { BiomarkerDefinition, BiomarkerResult } from "@/types";
import { BiomarkerProgramEssentialView } from "@/components/dashboard/BiomarkerProgramEssentialView";
import { UntestedBiomarkerCard } from "@/components/dashboard/UntestedBiomarkerCard";
import { isCatalogBiomarker } from "@/lib/catalog-biomarkers";
import { shouldShowPortalMarkerCard, CATEGORY_ORDER } from "@/lib/biomarkers/panel-biomarker-display";
import {
  clampProgramForGender,
  isProgramEssentialSlug,
  type ProgramEssentialSlug,
} from "@/lib/program-essential-panels";
import { getWomensHealthSubcategory } from "@/lib/womens-health-biomarker-subcategories";
import { buildEvaluatedHistory, type EvaluatedHistoryPoint } from "@/lib/biomarkers/history";
import { Search, Filter, X, Loader2, Info, User, BookOpen, LayoutGrid, List, Stethoscope } from "lucide-react";

type FilterStatus = "all" | "optimal" | "suboptimal" | "out_of_range" | "not_tested";

const FILTER_LABEL: Record<Exclude<FilterStatus, "all">, string> = {
  optimal: STATUS_LABEL.optimal,
  suboptimal: STATUS_LABEL.suboptimal,
  out_of_range: STATUS_LABEL.out_of_range,
  not_tested: NOT_TESTED_LABEL,
};
type BiomarkerViewMode = "categories" | "program";

export default function BiomarkersPage() {
  return (
    <Suspense fallback={<BiomarkerGridSkeleton />}>
      <BiomarkersPageContent />
    </Suspense>
  );
}

function BiomarkersPageContent() {
  const searchParams = useSearchParams();
  const categoryParam = searchParams?.get("category");
  const initialCategory =
    categoryParam && categoryParam in bloodPanelConfig
      ? (categoryParam as BloodPanelCategoryKey)
      : null;
  const viewParam = searchParams?.get("view");
  const initialView: BiomarkerViewMode =
    viewParam === "program" ? "program" : "categories";
  const programParam = searchParams?.get("program");
  const womensHealthSubcategory = getWomensHealthSubcategory(searchParams?.get("subcategory"));
  const requestedProgram: ProgramEssentialSlug =
    programParam && isProgramEssentialSlug(programParam)
      ? programParam
      : "WEIGHT_MANAGEMENT";

  const { user } = useAuth();
  const { data: biomarkerData, isLoading, error } = useBiomarkerResults(undefined, {
    latest: true,
    ensureDerived: true,
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<BloodPanelCategoryKey | null>(initialCategory);
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("all");
  // The open biomarker lives in the address (?marker=), so it can be linked
  // to and the browser's Back closes it.
  const { markerId: markerParam, openMarker, closeMarker } = useMarkerParam();
  const openMarkerId = parseMarkerParam(markerParam);
  const [viewMode, setViewMode] = useState<BiomarkerViewMode>(
    initialCategory ? "categories" : initialView
  );
  const [layoutMode, setLayoutMode] = useState<"list" | "cards">("list");
  const [visibleGroupCount, setVisibleGroupCount] = useState(3);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [rawHistoryByMarker, setRawHistoryByMarker] = useState<Record<string, BiomarkerResult[]>>({});
  const [selectedProgram, setSelectedProgram] = useState<ProgramEssentialSlug>(requestedProgram);
  const resultsFilterRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Keep category filter in sync with ?category= and jump to the results search section.
  useEffect(() => {
    const nextCategory =
      categoryParam && categoryParam in bloodPanelConfig
        ? (categoryParam as BloodPanelCategoryKey)
        : null;
    setSelectedCategory(nextCategory);
    if (nextCategory) {
      setViewMode("categories");
    }
  }, [categoryParam]);

  useEffect(() => {
    const shouldScroll =
      Boolean(categoryParam && categoryParam in bloodPanelConfig) ||
      (typeof window !== "undefined" && window.location.hash === "#biomarker-results");
    if (!shouldScroll || viewMode !== "categories" || isLoading) return;

    const frame = window.requestAnimationFrame(() => {
      resultsFilterRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      searchInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [categoryParam, viewMode, isLoading]);

  // Get user gender for gender-specific ranges
  const gender: Gender = user?.gender === "female" ? "female" : "male";

  const { summary } = useBiomarkerSummary();

  // Status for one result, from the same single function the cards and the
  // summary use, so a filter always matches the badges it lists.
  const statusFor = useCallback(
    (biomarkerId: string, value: number): MemberStatus =>
      evaluateMarker(biomarkerId, value, gender).status,
    [gender]
  );

  useEffect(() => {
    setSelectedProgram((current) => clampProgramForGender(current, gender));
  }, [gender]);

  // Fetch multi-test history in the background for sparklines and the detail chart.
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetch("/api/biomarkers/history?months=60&limit=20", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            biomarkers?: {
              biomarkerId: string;
              unit?: string;
              history?: { date: string; value: number; status: string }[];
            }[];
          } | null
        ) => {
          if (!active || !data?.biomarkers) return;
          const next: Record<string, BiomarkerResult[]> = {};
          for (const entry of data.biomarkers) {
            if (!entry.biomarkerId || !Array.isArray(entry.history)) continue;
            next[entry.biomarkerId] = entry.history.map((pt, idx) => ({
              id: `${entry.biomarkerId}:${pt.date}:${idx}`,
              biomarkerId: entry.biomarkerId,
              value: pt.value,
              unit: entry.unit || "",
              status: (pt.status?.toLowerCase() || "normal") as BiomarkerResult["status"],
              testedAt: pt.date,
              labReportId: "",
              notes: "",
            }));
          }
          setRawHistoryByMarker(next);
        }
      )
      .catch(() => {
        // Non-blocking: cards and drawer still work with the latest result.
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const evaluatedHistoryByMarker = useMemo(() => {
    const out: Record<string, EvaluatedHistoryPoint[]> = {};
    for (const [id, points] of Object.entries(rawHistoryByMarker)) {
      out[id] = buildEvaluatedHistory(id, points, gender);
    }
    return out;
  }, [rawHistoryByMarker, gender]);

  // Transform API data to a lookup map by biomarkerId (derived values persisted server-side)
  const biomarkerResultsMap = useMemo(() => {
    const map: Record<string, BiomarkerResult> = {};
    if (biomarkerData?.results) {
      for (const r of biomarkerData.results) {
        if (!isCatalogBiomarker(r.biomarkerId)) continue;
        map[r.biomarkerId] = {
          id: r.id,
          biomarkerId: r.biomarkerId,
          value: r.value,
          unit: r.biomarker?.unit || "",
          status: r.status?.toLowerCase() as BiomarkerResult["status"],
          testedAt: r.testedAt,
          labReportId: r.labReportId || "",
          notes: r.notes || "",
          previousValue: r.previousValue,
          trend: r.trend?.toLowerCase() as "up" | "down" | "stable" | undefined,
        };
      }
    }
    return map;
  }, [biomarkerData]);

  // Get all biomarkers with their results (or null if not tested)
  const allBiomarkersWithResults = useMemo(() => {
    const items: {
      category: BloodPanelCategoryKey;
      categoryName: string;
      biomarker: BloodPanelBiomarker;
      result: BiomarkerResult | null;
      biomarkerDef: BiomarkerDefinition | undefined;
    }[] = [];

    for (const [category, config] of Object.entries(bloodPanelConfig)) {
      for (const biomarker of config.biomarkers) {
        const result = biomarkerResultsMap[biomarker.id] || null;
        if (!shouldShowPortalMarkerCard(biomarker.id, result !== null)) continue;
        const biomarkerDef = getBiomarkerById(biomarker.id);
        items.push({
          category: category as BloodPanelCategoryKey,
          categoryName: config.name,
          biomarker,
          result,
          biomarkerDef,
        });
      }
    }

    return items;
  }, [biomarkerResultsMap]);

  const visibleCategories = useMemo(() => {
    const keys = new Set(allBiomarkersWithResults.map((item) => item.category));
    return CATEGORY_ORDER.filter((key) => keys.has(key));
  }, [allBiomarkersWithResults]);

  // Filter biomarkers
  const filteredBiomarkers = useMemo(() => {
    const categoryFilter =
      selectedCategory && visibleCategories.includes(selectedCategory)
        ? selectedCategory
        : null;

    return allBiomarkersWithResults.filter(({ category, biomarker, result }) => {
      // Category filter
      if (categoryFilter && category !== categoryFilter) {
        return false;
      }

      // Status filter: the same status the card and the counts show.
      if (statusFilter !== "all") {
        if (statusFilter === "not_tested") {
          if (result !== null) return false;
        } else {
          if (!result) return false;
          if (statusFor(biomarker.id, result.value) !== statusFilter) return false;
        }
      }

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        return (
          biomarker.name.toLowerCase().includes(query) ||
          biomarker.shortName.toLowerCase().includes(query) ||
          category.toLowerCase().includes(query)
        );
      }

      return true;
    });
  }, [allBiomarkersWithResults, selectedCategory, visibleCategories, statusFilter, searchQuery, statusFor]);

  // Group by category
  const groupedBiomarkers = useMemo(() => {
    const groups = {} as Partial<
      Record<BloodPanelCategoryKey, typeof filteredBiomarkers>
    >;

    for (const item of filteredBiomarkers) {
      if (!groups[item.category]) {
        groups[item.category] = [];
      }
      groups[item.category]!.push(item);
    }

    return CATEGORY_ORDER.filter((key) => groups[key]?.length).map((key) => ({
      category: key,
      items: groups[key]!,
    }));
  }, [filteredBiomarkers]);

  // Counts come from the shared server summary, the same object Overview reads.
  // While it loads, the same status function counts each marker once (a marker
  // shown under two categories is still one marker).
  const counts = useMemo(() => {
    if (summary) {
      return {
        optimal: summary.counts.optimal,
        suboptimal: summary.counts.suboptimal,
        outOfRange: summary.counts.outOfRange,
        notTested: summary.counts.notTested,
        tested: summary.counts.tested,
        totalInPanel: summary.counts.inPanel,
      };
    }

    const seen = new Set<string>();
    let optimal = 0;
    let suboptimal = 0;
    let outOfRange = 0;
    let tested = 0;

    for (const item of allBiomarkersWithResults) {
      if (seen.has(item.biomarker.id)) continue;
      seen.add(item.biomarker.id);
      if (!item.result) continue;
      tested++;
      const status = statusFor(item.biomarker.id, item.result.value);
      if (status === "optimal") optimal++;
      else if (status === "suboptimal") suboptimal++;
      else if (status === "out_of_range") outOfRange++;
    }

    return {
      optimal,
      suboptimal,
      outOfRange,
      notTested: seen.size - tested,
      tested,
      totalInPanel: seen.size,
    };
  }, [summary, allBiomarkersWithResults, statusFor]);

  const coveragePercent =
    counts.totalInPanel > 0 ? Math.round((counts.tested / counts.totalInPanel) * 100) : 0;

  // A marker listed under two categories is still one marker, so "Showing n of m"
  // can never show more than the panel holds.
  const shownBiomarkerCount = useMemo(
    () => new Set(filteredBiomarkers.map((item) => item.biomarker.id)).size,
    [filteredBiomarkers]
  );

  const handleBiomarkerClick = (
    biomarkerDef: BiomarkerDefinition | undefined,
    _result: BiomarkerResult | null,
    _panelBiomarker?: BloodPanelBiomarker
  ) => {
    if (biomarkerDef) openMarker(biomarkerDef.id);
  };

  // What the drawer shows, worked out from the marker in the address. A marker
  // on this page's list uses that row. Any other catalogue marker (one reached
  // from search or a link that has no result yet) opens as not tested.
  const selectedBiomarker = useMemo(() => {
    if (!openMarkerId || isLoading) return null;
    const row = allBiomarkersWithResults.find(
      (item) => item.biomarker.id === openMarkerId && item.biomarkerDef
    );
    if (row?.biomarkerDef) {
      return { biomarker: row.biomarkerDef, result: row.result, panelBiomarker: row.biomarker };
    }
    const biomarkerDef = getBiomarkerById(openMarkerId);
    const panelBiomarker = getBiomarkerFromPanel(openMarkerId)?.biomarker;
    if (!biomarkerDef || !panelBiomarker) return null;
    return { biomarker: biomarkerDef, result: null, panelBiomarker };
  }, [openMarkerId, isLoading, allBiomarkersWithResults]);

  const clearFilters = () => {
    setSearchQuery("");
    setSelectedCategory(null);
    setStatusFilter("all");
  };

  const hasActiveFilters = searchQuery || selectedCategory || statusFilter !== "all";

  // Reveal more categories as the member scrolls down the full list.
  const showAllCategories = Boolean(hasActiveFilters);
  const displayedGroups = useMemo(
    () => (showAllCategories ? groupedBiomarkers : groupedBiomarkers.slice(0, visibleGroupCount)),
    [groupedBiomarkers, showAllCategories, visibleGroupCount]
  );
  const hasMoreCategories = !showAllCategories && visibleGroupCount < groupedBiomarkers.length;

  useEffect(() => {
    if (!hasMoreCategories) return;
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisibleGroupCount(groupedBiomarkers.length);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleGroupCount((count) => Math.min(groupedBiomarkers.length, count + 2));
        }
      },
      { rootMargin: "320px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreCategories, groupedBiomarkers.length]);

  // Loading state: a skeleton in the shape of the page.
  if (isLoading) {
    return <BiomarkerGridSkeleton />;
  }

  // Error state
  if (error) {
    return (
      <Card className="border-red-200 bg-red-50/50">
        <CardContent className="py-12 text-center">
          <p className="text-red-600 mb-2">Error loading biomarkers</p>
          <p className="text-muted-foreground text-sm">{error}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif text-foreground">
            Biomarkers
          </h1>
          <p className="text-muted-foreground mt-1">
            {viewMode === "program"
              ? gender === "female"
                ? "Essential monitoring panels by clinical program — Weight, Hair, or Women's"
                : "Essential monitoring panels by clinical program — Weight, Hair, or Men's"
              : `View and explore ${counts.totalInPanel} biomarkers across ${visibleCategories.length} health categories`}
          </p>
        </div>
        <Link
          href="/dashboard/health/biomarkers/learn"
          className="hidden sm:flex items-center gap-2 px-4 py-2 bg-primary/5 border border-primary/20 rounded-lg text-sm font-medium text-primary hover:bg-primary/10 transition-colors flex-shrink-0"
        >
          <BookOpen className="w-4 h-4" />
          Learn about Biomarkers
        </Link>
      </div>

      {/* Mobile Learn Link */}
      <Link
        href="/dashboard/health/biomarkers/learn"
        className="sm:hidden flex items-center justify-center gap-2 px-4 py-3 bg-primary/5 border border-primary/20 rounded-xl text-sm font-medium text-primary hover:bg-primary/10 transition-colors"
      >
        <BookOpen className="w-4 h-4" />
        Learn about Biomarkers
      </Link>

      {/* View mode: full catalog vs program essential panels */}
      <Tabs
        value={viewMode}
        onValueChange={(v) => setViewMode(v as BiomarkerViewMode)}
      >
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1">
          <TabsTrigger value="categories" className="gap-1.5 px-2 py-2 text-xs sm:gap-2 sm:px-3 sm:text-sm">
            <LayoutGrid className="h-4 w-4 shrink-0" />
            <span className="truncate">Categories</span>
          </TabsTrigger>
          <TabsTrigger value="program" className="gap-1.5 px-2 py-2 text-xs sm:gap-2 sm:px-3 sm:text-sm">
            <Stethoscope className="h-4 w-4 shrink-0" />
            <span className="truncate sm:hidden">Program</span>
            <span className="hidden truncate sm:inline">By program</span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {viewMode === "program" ? (
        <BiomarkerProgramEssentialView
          program={selectedProgram}
          onProgramChange={setSelectedProgram}
          rows={allBiomarkersWithResults}
          gender={gender}
          womensHealthSubcategory={
            selectedProgram === "WOMENS_HEALTH" ? womensHealthSubcategory : undefined
          }
          onBiomarkerClick={handleBiomarkerClick}
        />
      ) : (
        <>
      {/* Summary Stats - Based on Your Test Results */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card className="bg-primary/5 border-primary/20">
          <CardContent className="py-3 px-4 text-center">
            <p className="text-2xl font-bold text-primary">{counts.tested}</p>
            <p className="text-xs text-muted-foreground">Tested</p>
          </CardContent>
        </Card>
        <Card className="mstatus-optimal">
          <CardContent className="py-3 px-4 text-center">
            <p className="text-2xl font-bold tabular-nums">{counts.optimal}</p>
            <p className="text-xs">{STATUS_LABEL.optimal}</p>
          </CardContent>
        </Card>
        <Card className="mstatus-suboptimal">
          <CardContent className="py-3 px-4 text-center">
            <p className="text-2xl font-bold tabular-nums">{counts.suboptimal}</p>
            <p className="text-xs">{STATUS_LABEL.suboptimal}</p>
          </CardContent>
        </Card>
        <Card className="mstatus-out-of-range">
          <CardContent className="py-3 px-4 text-center">
            <p className="text-2xl font-bold tabular-nums">{counts.outOfRange}</p>
            <p className="text-xs">{STATUS_LABEL.out_of_range}</p>
          </CardContent>
        </Card>
        <Card className="mstatus-not-tested">
          <CardContent className="py-3 px-4 text-center">
            <p className="text-2xl font-bold tabular-nums">{counts.notTested}</p>
            <p className="text-xs">{NOT_TESTED_LABEL}</p>
          </CardContent>
        </Card>
      </div>
      {/* Panel coverage + filters — deep-linked from dashboard category cards */}
      <div id="biomarker-results" ref={resultsFilterRef} className="scroll-mt-24 space-y-4">
      <p className="text-xs text-muted-foreground">
        Your results: {counts.tested} of {counts.totalInPanel} biomarkers tested ({coveragePercent}% coverage)
      </p>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="space-y-4">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                placeholder="Search biomarkers..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>

            {/* Status Filter */}
            <div className="space-y-2">
              <span className="text-sm text-muted-foreground">Status:</span>
              <Tabs value={statusFilter} onValueChange={(v) => setStatusFilter(v as FilterStatus)}>
                <div className="overflow-x-auto pb-1 sm:overflow-visible sm:pb-0">
                  <TabsList className="w-max sm:w-auto sm:flex-wrap sm:h-auto gap-1">
                    <TabsTrigger value="all" className="text-xs sm:text-sm">All</TabsTrigger>
                    <TabsTrigger value="optimal" className="text-xs sm:text-sm data-[state=active]:bg-emerald-50 data-[state=active]:text-emerald-800">
                      {FILTER_LABEL.optimal} ({counts.optimal})
                    </TabsTrigger>
                    <TabsTrigger value="suboptimal" className="text-xs sm:text-sm data-[state=active]:bg-amber-50 data-[state=active]:text-amber-900">
                      {FILTER_LABEL.suboptimal} ({counts.suboptimal})
                    </TabsTrigger>
                    <TabsTrigger value="out_of_range" className="text-xs sm:text-sm data-[state=active]:bg-red-50 data-[state=active]:text-red-800">
                      {FILTER_LABEL.out_of_range} ({counts.outOfRange})
                    </TabsTrigger>
                    <TabsTrigger value="not_tested" className="text-xs sm:text-sm data-[state=active]:bg-slate-100 data-[state=active]:text-slate-600">
                      {FILTER_LABEL.not_tested} ({counts.notTested})
                    </TabsTrigger>
                  </TabsList>
                </div>
              </Tabs>
            </div>

            {/* Category Pills */}
            <div className="space-y-2">
              <span className="text-sm text-muted-foreground">Category:</span>
              <div className="overflow-x-auto pb-1 sm:overflow-visible sm:pb-0">
                <div className="flex w-max sm:w-auto sm:flex-wrap items-center gap-2">
                  <Button
                    variant={selectedCategory === null ? "secondary" : "ghost"}
                    size="sm"
                    className="shrink-0"
                    onClick={() => setSelectedCategory(null)}
                  >
                    All
                  </Button>
                  {visibleCategories.map((catKey) => {
                    const config = bloodPanelConfig[catKey];
                    return (
                      <Button
                        key={catKey}
                        variant={selectedCategory === catKey ? "secondary" : "ghost"}
                        size="sm"
                        className="shrink-0"
                        onClick={() => setSelectedCategory(catKey)}
                        style={selectedCategory === catKey ? {
                          backgroundColor: `${config.color}15`,
                          color: config.color
                        } : undefined}
                      >
                        {config.name}
                      </Button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Active Filters */}
            {hasActiveFilters && (
              <div className="flex items-center gap-2 pt-2 border-t border-border">
                <span className="text-sm text-muted-foreground">Active filters:</span>
                {searchQuery && (
                  <Badge variant="secondary" className="gap-1">
                    Search: {searchQuery}
                    <X
                      className="w-3 h-3 cursor-pointer hover:text-foreground"
                      onClick={() => setSearchQuery("")}
                    />
                  </Badge>
                )}
                {selectedCategory && (
                  <Badge variant="secondary" className="gap-1">
                    {bloodPanelConfig[selectedCategory]?.name || selectedCategory}
                    <X
                      className="w-3 h-3 cursor-pointer hover:text-foreground"
                      onClick={() => setSelectedCategory(null)}
                    />
                  </Badge>
                )}
                {statusFilter !== "all" && (
                  <Badge variant="secondary" className="gap-1">
                    {FILTER_LABEL[statusFilter]}
                    <X
                      className="w-3 h-3 cursor-pointer hover:text-foreground"
                      onClick={() => setStatusFilter("all")}
                    />
                  </Badge>
                )}
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  Clear all
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
      </div>

      {/* Results Count with Gender Indicator + Layout Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Showing {shownBiomarkerCount} of {counts.totalInPanel} biomarkers
        </p>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-1">
            <User className="w-3 h-3" />
            <span>{gender === 'male' ? 'Male' : 'Female'} ranges</span>
          </div>
          <div className="flex items-center gap-1">
            <Info className="w-3 h-3" />
            <span>Australian SI units</span>
          </div>
          <div
            className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5"
            role="group"
            aria-label="Biomarker layout"
          >
            <button
              type="button"
              onClick={() => setLayoutMode("list")}
              aria-pressed={layoutMode === "list"}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                layoutMode === "list"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden />
              List
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode("cards")}
              aria-pressed={layoutMode === "cards"}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                layoutMode === "cards"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
              Cards
            </button>
          </div>
        </div>
      </div>

      {/* Biomarkers - Grouped by Category */}
      {groupedBiomarkers.length > 0 ? (
        <div className="space-y-8">
          {displayedGroups.map(({ category, items }) => {
            const catKey = category;
            const config = bloodPanelConfig[catKey];
            const Icon = config.icon;
            const testedCount = items.filter(i => i.result !== null).length;
            const notTestedCount = items.length - testedCount;

            return (
              <div key={category}>
                <div className="flex items-center gap-3 mb-4">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center"
                    style={{ backgroundColor: `${config.color}15` }}
                  >
                    <Icon className="w-5 h-5" style={{ color: config.color }} />
                  </div>
                  <div>
                    <h2 className="text-lg font-medium text-foreground">
                      {config.name}
                    </h2>
                    <p className="text-xs text-muted-foreground">{config.description}</p>
                  </div>
                  <div className="flex gap-2 ml-auto">
                    <Badge variant="secondary">{testedCount} tested</Badge>
                    {notTestedCount > 0 && (
                      <Badge variant="outline" className="text-gray-500">{notTestedCount} pending</Badge>
                    )}
                  </div>
                </div>
                {layoutMode === "list" ? (
                  <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                    {items.map(({ biomarker, result, biomarkerDef }) => (
                      <BiomarkerListRow
                        key={biomarker.id}
                        biomarker={biomarkerDef ?? null}
                        panelBiomarker={biomarker}
                        result={result}
                        history={evaluatedHistoryByMarker[biomarker.id]}
                        gender={gender}
                        onClick={
                          biomarkerDef
                            ? () => handleBiomarkerClick(biomarkerDef, result, biomarker)
                            : undefined
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {items.map(({ biomarker, result, biomarkerDef }) =>
                      result && biomarkerDef ? (
                        <BiomarkerCard
                          key={biomarker.id}
                          biomarker={biomarkerDef}
                          result={result}
                          history={evaluatedHistoryByMarker[biomarker.id]}
                          gender={gender}
                          panelBiomarker={biomarker}
                          onClick={() => handleBiomarkerClick(biomarkerDef, result, biomarker)}
                        />
                      ) : (
                        <UntestedBiomarkerCard
                          key={biomarker.id}
                          biomarker={biomarker}
                          gender={gender}
                          categoryColor={config.color}
                          onClick={
                            biomarkerDef
                              ? () => handleBiomarkerClick(biomarkerDef, null, biomarker)
                              : undefined
                          }
                        />
                      )
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {hasMoreCategories && (
            <div ref={loadMoreRef} className="flex justify-center py-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setVisibleGroupCount(groupedBiomarkers.length)}
              >
                Show all categories ({groupedBiomarkers.length - visibleGroupCount} more)
              </Button>
            </div>
          )}
        </div>
      ) : (
        <Card className="py-12">
          <CardContent className="text-center">
            <Filter className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">No biomarkers found</h3>
            <p className="text-muted-foreground mb-4">
              Try adjusting your filters or search query
            </p>
            <Button onClick={clearFilters}>Clear filters</Button>
          </CardContent>
        </Card>
      )}
        </>
      )}

      {/* Biomarker Detail Dialog */}
      <BiomarkerDetailDialog
        biomarker={selectedBiomarker?.biomarker || null}
        result={selectedBiomarker?.result || null}
        history={
          selectedBiomarker?.biomarker
            ? rawHistoryByMarker[selectedBiomarker.biomarker.id] || []
            : []
        }
        gender={gender}
        panelBiomarker={selectedBiomarker?.panelBiomarker}
        open={!!selectedBiomarker}
        onOpenChange={(open) => !open && closeMarker()}
      />
    </div>
  );
}
