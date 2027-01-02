"use client";

import { Suspense, useCallback, useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { DiscoverSystems } from "@/components/portal/health/DiscoverSystems";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useBiomarkerResults } from "@/hooks/useApi";
import { BiomarkerCard } from "@/components/dashboard/BiomarkerCard";
import { BiomarkerSummaryCard } from "@/components/dashboard/BiomarkerSummaryCard";
import { CategoryCard } from "@/components/dashboard/CategoryCard";
import { BiomarkerListRow } from "@/components/dashboard/BiomarkerListRow";
import { BiomarkerDetailDialog } from "@/components/dashboard/BiomarkerDetailDialog";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getBiomarkerById } from "@/data/biomarkers";
import {
  bloodPanelConfig,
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
import { UntestedBiomarkerCard } from "@/components/dashboard/UntestedBiomarkerCard";
import { isCatalogBiomarker } from "@/lib/catalog-biomarkers";
import { shouldShowPortalMarkerCard, CATEGORY_ORDER } from "@/lib/biomarkers/panel-biomarker-display";
import { buildEvaluatedHistory, type EvaluatedHistoryPoint } from "@/lib/biomarkers/history";
import { Search, Filter, X, LayoutGrid, List } from "lucide-react";

type FilterStatus = "all" | "optimal" | "suboptimal" | "out_of_range" | "not_tested";

const FILTER_LABEL: Record<Exclude<FilterStatus, "all">, string> = {
  optimal: STATUS_LABEL.optimal,
  suboptimal: STATUS_LABEL.suboptimal,
  out_of_range: STATUS_LABEL.out_of_range,
  not_tested: NOT_TESTED_LABEL,
};

function BiomarkerSearchField({
  value,
  onChange,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  inputRef: (node: HTMLInputElement | null) => void;
}) {
  return (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        placeholder="Search biomarkers..."
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pl-10"
        aria-label="Search biomarkers"
      />
    </div>
  );
}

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
  const [layoutMode, setLayoutMode] = useState<"list" | "cards">("list");
  const loopLayout = useLoopLayout();
  const [showEveryResult, setShowEveryResult] = useState(false);
  // A link straight to the result list (#biomarker-results) opens the list.
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#biomarker-results") setShowEveryResult(true);
  }, []);
  const [visibleGroupCount, setVisibleGroupCount] = useState(3);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [rawHistoryByMarker, setRawHistoryByMarker] = useState<Record<string, BiomarkerResult[]>>({});
  const resultsFilterRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const categoryScrollKeyRef = useRef<BloodPanelCategoryKey | null>(null);
  const [categoryScrollNonce, setCategoryScrollNonce] = useState(0);

  // Keep category filter in sync with ?category= and jump to that category.
  useEffect(() => {
    const nextCategory =
      categoryParam && categoryParam in bloodPanelConfig
        ? (categoryParam as BloodPanelCategoryKey)
        : null;
    setSelectedCategory(nextCategory);
    if (nextCategory) {
      categoryScrollKeyRef.current = nextCategory;
    }
  }, [categoryParam]);

  useEffect(() => {
    if (isLoading) return;

    const scrollKey = categoryScrollKeyRef.current;
    const hashResults =
      typeof window !== "undefined" && window.location.hash === "#biomarker-results";
    if (!scrollKey && !hashResults) return;

    let innerFrame = 0;
    const frame = window.requestAnimationFrame(() => {
      innerFrame = window.requestAnimationFrame(() => {
        if (scrollKey && selectedCategory === scrollKey) {
          const section = document.getElementById(`biomarker-category-${scrollKey}`);
          if (section) {
            const scroller = document.scrollingElement ?? document.documentElement;
            const top = section.getBoundingClientRect().top + scroller.scrollTop - 96;
            scroller.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
            categoryScrollKeyRef.current = null;
            return;
          }
        }
        if (!scrollKey && hashResults) {
          resultsFilterRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          const visibleSearch = [...document.querySelectorAll<HTMLInputElement>("[data-biomarker-search] input")].find(
            (input) => input.getClientRects().length > 0
          );
          (visibleSearch ?? searchInputRef.current)?.focus({ preventScroll: true });
        }
      });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(innerFrame);
    };
  }, [categoryParam, selectedCategory, isLoading, categoryScrollNonce]);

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

  const categoryCards = useMemo(() => {
    if (summary?.categories?.length) {
      return summary.categories
        .filter((category) => visibleCategories.includes(category.key))
        .map((category) => ({
          key: category.key,
          name: category.name,
          color: category.color,
          icon: bloodPanelConfig[category.key].icon,
          score: category.score,
          tested: category.tested,
          optimal: category.optimal,
          suboptimal: category.suboptimal,
          outOfRange: category.outOfRange,
        }));
    }
    return visibleCategories.map((key) => {
      const config = bloodPanelConfig[key];
      const items = allBiomarkersWithResults.filter((item) => item.category === key);
      let tested = 0;
      let optimal = 0;
      let suboptimal = 0;
      let outOfRange = 0;
      for (const item of items) {
        if (!item.result) continue;
        tested += 1;
        const status = statusFor(item.biomarker.id, item.result.value);
        if (status === "optimal") optimal += 1;
        else if (status === "suboptimal") suboptimal += 1;
        else if (status === "out_of_range") outOfRange += 1;
      }
      return {
        key,
        name: config.name,
        color: config.color,
        icon: config.icon,
        score: null as number | null,
        tested,
        optimal,
        suboptimal,
        outOfRange,
      };
    });
  }, [allBiomarkersWithResults, statusFor, summary, visibleCategories]);

  const openCategory = (key: BloodPanelCategoryKey) => {
    if (selectedCategory === key) {
      setSelectedCategory(null);
      return;
    }
    categoryScrollKeyRef.current = key;
    setSelectedCategory(key);
    setCategoryScrollNonce((count) => count + 1);
  };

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

  // Loop layout: the page opens on the summary, organs and groups. The full
  // marker list shows once the member opens a group, filters, or asks for it.
  const showResultList = !loopLayout || Boolean(hasActiveFilters) || showEveryResult;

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
      {loopLayout ? (
        <div>
          <h2 className="font-serif text-xl text-foreground">Blood results</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {counts.tested} of {counts.totalInPanel} markers tested
          </p>
        </div>
      ) : (
      <div>
        <h1 className="text-2xl sm:text-3xl font-serif text-foreground">
          Biomarkers
        </h1>
        <p className="text-muted-foreground mt-1">
          View and explore {counts.totalInPanel} biomarkers across {visibleCategories.length} health categories
        </p>
      </div>
      )}

      <BiomarkerSummaryCard
        tested={counts.tested}
        optimal={counts.optimal}
        suboptimal={counts.suboptimal}
        outOfRange={counts.outOfRange}
        lastUpdated={summary?.panelDate ?? ""}
        showViewAll={false}
      />

      {showResultList ? (
      <div className="sm:hidden" data-biomarker-search="mobile">
        <BiomarkerSearchField
          value={searchQuery}
          onChange={setSearchQuery}
          inputRef={(node) => {
            if (node && node.getClientRects().length > 0) searchInputRef.current = node;
          }}
        />
      </div>
      ) : null}

      {loopLayout && categoryCards.length > 0 ? (
        <>
          <DiscoverSystems systems={categoryCards} activeKey={selectedCategory} onOpen={openCategory} />
          {showResultList ? null : (
            <div>
              <Button type="button" variant="outline" className="rounded-full" onClick={() => setShowEveryResult(true)}>
                View every result
              </Button>
            </div>
          )}
        </>
      ) : categoryCards.length > 0 ? (
        <div>
          <h2 className="mb-4 text-xl font-serif text-foreground">Categories</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {categoryCards.map((cat) => (
              <CategoryCard
                key={cat.key}
                name={cat.name}
                color={cat.color}
                icon={cat.icon}
                score={cat.score}
                tested={cat.tested}
                optimal={cat.optimal}
                suboptimal={cat.suboptimal}
                outOfRange={cat.outOfRange}
                isActive={selectedCategory === cat.key}
                onClick={() => openCategory(cat.key)}
              />
            ))}
          </div>
        </div>
      ) : null}

      {showResultList ? (
      <>
      {/* Filters — deep-linked from dashboard category cards */}
      <div id="biomarker-results" ref={resultsFilterRef} className="scroll-mt-24 space-y-4">
      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col gap-4">
            {/* Search stays with the filters on desktop. */}
            <div className="hidden sm:block" data-biomarker-search="desktop">
              <BiomarkerSearchField
                value={searchQuery}
                onChange={setSearchQuery}
                inputRef={(node) => {
                  if (node && node.getClientRects().length > 0) searchInputRef.current = node;
                }}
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

      <div className="flex justify-end">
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
              <div
                key={category}
                id={`biomarker-category-${category}`}
                className={`scroll-mt-24 ${selectedCategory === category ? "min-h-[calc(100dvh-6rem)]" : ""}`}
              >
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
      ) : null}

      {loopLayout ? (
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-serif text-xl text-foreground">Records</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Original lab, scan and test reports, ready to download or share with your GP.
            </p>
          </div>
          <Button asChild variant="outline" className="shrink-0 rounded-full">
            <Link href={MEMBER_ROUTES.records}>Open records</Link>
          </Button>
        </section>
      ) : null}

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
