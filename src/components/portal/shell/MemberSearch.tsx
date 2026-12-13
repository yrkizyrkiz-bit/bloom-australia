"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, CornerDownLeft, FileText, LayoutGrid, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { bloodPanelConfig } from "@/data/bloodPanelConfig";
import { getBiomarkerById } from "@/data/biomarkers";
import { biomarkerPlainName } from "@/lib/biomarker-patient-copy";
import { getProgramCardsForGender, SUPPLEMENTS_CARD } from "@/lib/programs/catalog";
import { MEMBER_ROUTES, type NavAccess } from "@/lib/portal/navigation";
import {
  buildSearchIndex,
  groupSearchResults,
  searchPortal,
  type SearchableMarker,
  type SearchableService,
  type SearchGroup,
} from "@/lib/portal/search";

interface MemberSearchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  access: NavAccess;
  gender?: string | null;
}

const GROUP_ICON: Record<SearchGroup, typeof Search> = {
  pages: FileText,
  biomarkers: Activity,
  services: LayoutGrid,
};

function catalogueMarkers(): SearchableMarker[] {
  const markers: SearchableMarker[] = [];
  const seen = new Set<string>();
  for (const category of Object.values(bloodPanelConfig)) {
    for (const marker of category.biomarkers) {
      if (seen.has(marker.id)) continue;
      seen.add(marker.id);
      markers.push({
        id: marker.id,
        name: marker.name,
        shortName: marker.shortName,
        commonName: biomarkerPlainName(marker.id),
        fullName: getBiomarkerById(marker.id)?.name ?? null,
      });
    }
  }
  return markers;
}

function catalogueServices(gender: string | null | undefined): SearchableService[] {
  // Services open the Services page, which applies each member's own
  // eligibility and enrolment rules before offering a program.
  const programs = getProgramCardsForGender(gender).map((card) => ({
    id: card.key,
    label: card.label,
    description: card.tagline,
    href: MEMBER_ROUTES.services,
  }));
  return [
    ...programs,
    {
      id: "supplements",
      label: SUPPLEMENTS_CARD.label,
      description: SUPPLEMENTS_CARD.tagline,
      href: MEMBER_ROUTES.supplements,
    },
  ];
}

/** Search box for pages, biomarkers and services. Opens over the page. */
export function MemberSearch({ open, onOpenChange, access, gender }: MemberSearchProps) {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);

  const index = useMemo(
    () =>
      buildSearchIndex({
        access,
        markers: catalogueMarkers(),
        services: catalogueServices(gender),
      }),
    [access, gender]
  );

  const sections = useMemo(() => groupSearchResults(searchPortal(index, query)), [index, query]);
  const flat = useMemo(() => sections.flatMap((section) => section.results), [sections]);
  const trimmed = query.trim();

  useEffect(() => {
    if (open) return;
    setQuery("");
    setHighlight(0);
  }, [open]);

  useEffect(() => {
    setHighlight(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    document
      .getElementById(`${listId}-option-${highlight}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [highlight, open, listId]);

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flat.length > 0) setHighlight((current) => (current + 1) % flat.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flat.length > 0) setHighlight((current) => (current - 1 + flat.length) % flat.length);
    } else if (event.key === "Home" && flat.length > 0) {
      event.preventDefault();
      setHighlight(0);
    } else if (event.key === "End" && flat.length > 0) {
      event.preventDefault();
      setHighlight(flat.length - 1);
    } else if (event.key === "Enter") {
      const target = flat[highlight];
      if (target) {
        event.preventDefault();
        go(target.href);
      }
    }
  };

  let optionIndex = -1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
        }}
        className="top-[12vh] max-w-xl translate-y-0 gap-0 overflow-hidden rounded-2xl border-border bg-card p-0 data-[state=closed]:slide-out-to-top-[10%] data-[state=open]:slide-in-from-top-[10%]"
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">
          Search pages, biomarkers and services. Use the arrow keys to move and Enter to open.
        </DialogDescription>

        <div className="flex items-center gap-3 border-b border-border px-4 pr-12">
          <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={flat.length > 0 ? `${listId}-option-${highlight}` : undefined}
            aria-label="Search pages, biomarkers and services"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search pages, biomarkers and services"
            className="h-14 w-full bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>

        <div id={listId} role="listbox" aria-label="Search results" className="max-h-[55vh] overflow-y-auto p-2">
          {trimmed === "" ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              Type a page, a biomarker such as LDL or ferritin, or a service.
            </p>
          ) : flat.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <p className="text-sm font-semibold text-foreground">No matches for “{trimmed}”</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Check the spelling, or try a shorter word.
              </p>
            </div>
          ) : (
            sections.map((section) => {
              const Icon = GROUP_ICON[section.group];
              return (
                <div key={section.group} role="group" aria-label={section.label} className="pb-1">
                  <p className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {section.label}
                  </p>
                  {section.results.map((result) => {
                    optionIndex += 1;
                    const position = optionIndex;
                    const active = position === highlight;
                    return (
                      <button
                        key={result.id}
                        id={`${listId}-option-${position}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        tabIndex={-1}
                        onMouseMove={() => setHighlight(position)}
                        onClick={() => go(result.href)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left outline-none transition-colors",
                          active ? "bg-primary/10" : "hover:bg-muted"
                        )}
                      >
                        <Icon
                          className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-muted-foreground")}
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {result.title}
                          </span>
                          {result.subtitle && (
                            <span className="block truncate text-xs text-muted-foreground">
                              {result.subtitle}
                            </span>
                          )}
                        </span>
                        {active && (
                          <CornerDownLeft className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
