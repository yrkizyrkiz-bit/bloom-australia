"use client";

import Link from "next/link";
import { Ellipsis } from "lucide-react";
import { cn } from "@/lib/utils";
import { mobileNavLabel } from "@/lib/portal/navigation";
import { SECTION_ICON } from "./nav-icons";
import type { MemberNav } from "./useMemberNav";

interface MemberTabBarProps {
  nav: MemberNav;
  moreOpen: boolean;
  onMoreOpenChange: (open: boolean) => void;
}

/**
 * Bottom tab bar on phones. Program areas show their own lower menu instead,
 * so this one steps aside there.
 */
export function MemberTabBar({ nav, moreOpen, onMoreOpenChange }: MemberTabBarProps) {
  const { mobile, activeSection, programRoute, accessPending, user } = nav;
  if (programRoute || !user) return null;

  const sectionHasTab = mobile.tabs.some((tab) => tab.id === activeSection);
  const moreActive = moreOpen || (activeSection !== null && !sectionHasTab);

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card safe-area-bottom md:hidden"
    >
      <ul className="flex h-16 items-stretch justify-around px-1">
        {accessPending
          ? [0, 1, 2, 3, 4].map((slot) => (
              <li key={slot} aria-hidden className="flex flex-1 items-center justify-center">
                <span className="h-8 w-10 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
              </li>
            ))
          : (
            <>
              {mobile.tabs.map((item) => {
                const Icon = SECTION_ICON[item.id as keyof typeof SECTION_ICON];
                const active = !moreOpen && activeSection === item.id;
                return (
                  <li key={item.id} className="flex-1">
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(tabClass, active ? tabActiveClass : tabIdleClass)}
                    >
                      <TabMarker active={active} />
                      <Icon className="h-5 w-5" aria-hidden />
                      <span className={cn("text-[11px] leading-none", active ? "font-semibold" : "font-medium")}>
                        {mobileNavLabel(item)}
                      </span>
                    </Link>
                  </li>
                );
              })}
              <li className="flex-1">
                <button
                  type="button"
                  onClick={() => onMoreOpenChange(true)}
                  aria-haspopup="dialog"
                  aria-expanded={moreOpen}
                  className={cn(tabClass, "w-full", moreActive ? tabActiveClass : tabIdleClass)}
                >
                  <TabMarker active={moreActive} />
                  <Ellipsis className="h-5 w-5" aria-hidden />
                  <span className={cn("text-[11px] leading-none", moreActive ? "font-semibold" : "font-medium")}>
                    More
                  </span>
                </button>
              </li>
            </>
          )}
      </ul>
    </nav>
  );
}

const tabClass =
  "relative flex h-full flex-col items-center justify-center gap-1 px-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const tabActiveClass = "text-primary";
const tabIdleClass = "text-muted-foreground hover:text-foreground";

function TabMarker({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "absolute top-0 h-0.5 w-8 rounded-full bg-primary transition-opacity motion-reduce:transition-none",
        active ? "opacity-100" : "opacity-0"
      )}
    />
  );
}
