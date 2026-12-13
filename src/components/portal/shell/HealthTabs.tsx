"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { HEALTH_TABS, resolveHealthTab } from "@/lib/portal/navigation";

/** Underline tabs across the top of every Health page. Each tab is a link, so it has its own address. */
export function HealthTabs() {
  const pathname = usePathname() || "";
  const activeTab = resolveHealthTab(pathname);
  const navRef = useRef<HTMLElement>(null);

  // On a narrow phone the row scrolls sideways. Keep the current tab in view
  // without moving the page itself.
  useEffect(() => {
    const nav = navRef.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !current) return;
    const navBox = nav.getBoundingClientRect();
    const tabBox = current.getBoundingClientRect();
    const margin = 16;
    if (tabBox.right > navBox.right - margin) {
      nav.scrollLeft += tabBox.right - navBox.right + margin;
    } else if (tabBox.left < navBox.left + margin) {
      nav.scrollLeft -= navBox.left + margin - tabBox.left;
    }
  }, [activeTab]);

  return (
    <nav
      ref={navRef}
      aria-label="Health"
      className="-mx-4 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      <ul className="flex min-w-max gap-5 sm:gap-6">
        {HEALTH_TABS.map((tab) => {
          const active = tab.id === activeTab;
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
  );
}
