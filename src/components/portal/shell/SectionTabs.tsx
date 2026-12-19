"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface SectionTab {
  id: string;
  label: string;
  href: string;
}

interface SectionTabsProps {
  /** Name of the area, read out as the name of the tab row. */
  label: string;
  tabs: readonly SectionTab[];
  activeId: string | null;
}

/** Underline tabs across the top of an area. Each tab is a link, so it has its own address. */
export function SectionTabs({ label, tabs, activeId }: SectionTabsProps) {
  const navRef = useRef<HTMLElement>(null);
  // Whether tabs lie beyond the left or right edge of the row.
  const [more, setMore] = useState({ left: false, right: false });

  // On a narrow phone the row scrolls sideways. Bring the current tab to the middle of the row,
  // without moving the page itself, so the tabs on either side of it show too.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const centre = () => {
      const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!current) return;
      const navBox = nav.getBoundingClientRect();
      const tabBox = current.getBoundingClientRect();
      // The browser keeps the result within the row, so a row that fits does not move.
      nav.scrollLeft += tabBox.left + tabBox.width / 2 - (navBox.left + navBox.width / 2);
    };
    centre();
    // The tabs change width when the page font arrives, so the place is worked out again then.
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) centre();
    });
    return () => {
      live = false;
    };
  }, [activeId]);

  // The scrollbar is hidden, so a fade at each edge is the cue that more tabs are there.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const left = nav.scrollLeft > 1;
      const right = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1;
      setMore((current) => (current.left === left && current.right === right ? current : { left, right }));
    };
    measure();
    nav.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    if (nav.firstElementChild) observer.observe(nav.firstElementChild);
    return () => {
      nav.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, []);

  const fade =
    "pointer-events-none absolute bottom-px top-0 w-10 from-background to-transparent transition-opacity motion-reduce:transition-none";

  return (
    <div className="relative -mx-4 sm:mx-0">
      <nav
        ref={navRef}
        aria-label={label}
        className="overflow-x-auto border-b border-border px-4 [scrollbar-width:none] sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        <ul className="flex min-w-max gap-5 sm:gap-6">
          {tabs.map((tab) => {
            const active = tab.id === activeId;
            return (
              <li key={tab.id}>
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "-mb-px inline-flex h-11 items-center border-b-2 text-sm outline-none transition-colors",
                    "focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary font-medium text-foreground"
                      : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
                  )}
                >
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div aria-hidden className={cn(fade, "left-0 bg-gradient-to-r", more.left ? "opacity-100" : "opacity-0")} />
      <div aria-hidden className={cn(fade, "right-0 bg-gradient-to-l", more.right ? "opacity-100" : "opacity-0")} />
    </div>
  );
}
