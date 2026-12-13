"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { ChevronsUpDown, Heart, LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { PROFILE_ITEMS, type NavItem } from "@/lib/portal/navigation";
import { PROFILE_ICON, SECTION_ICON } from "./nav-icons";
import { memberInitials, type MemberNav } from "./useMemberNav";

interface MemberSidebarProps {
  nav: MemberNav;
  /** Member chose the narrow icon rail. */
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}

/**
 * Persistent left navigation.
 *
 * Wide (256 px) on desktop unless the member collapsed it; a 48 px icon rail
 * on tablets and inside program areas, which bring their own side menu.
 * Hidden on phones, where the tab bar takes over.
 */
export function MemberSidebar({ nav, collapsed, onCollapsedChange }: MemberSidebarProps) {
  const {
    user,
    items,
    secondaryItems,
    activeSection,
    homeHref,
    programRoute,
    accessPending,
    logout,
  } = nav;
  // Labels show from the desktop breakpoint up, and only in the wide layout.
  const wide = !collapsed && !programRoute;
  const labelClass = wide ? "hidden lg:inline" : "hidden";
  const rowClass = wide ? "justify-center lg:justify-start lg:px-3" : "justify-center";
  const tipClass = wide ? "lg:hidden" : "";
  const profileActive = activeSection === "profile";

  // One floating label for the rail. It is positioned against the viewport so
  // the scrolling list cannot clip it.
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null);
  const showTip = useCallback((label: string, target: HTMLElement) => {
    const box = target.getBoundingClientRect();
    setTip({ label, top: box.top + box.height / 2 });
  }, []);
  const hideTip = useCallback(() => setTip(null), []);
  const tipHandlers = (label: string) => ({
    onMouseEnter: (event: React.MouseEvent<HTMLElement>) => showTip(label, event.currentTarget),
    onMouseLeave: hideTip,
    onFocus: (event: React.FocusEvent<HTMLElement>) => showTip(label, event.currentTarget),
    onBlur: hideTip,
    onPointerDown: hideTip,
  });

  const renderItem = (item: NavItem) => {
    const Icon = SECTION_ICON[item.id as keyof typeof SECTION_ICON];
    const active = activeSection === item.id;
    return (
      <li key={item.id}>
        <Link
          href={item.href}
          aria-label={item.label}
          {...tipHandlers(item.label)}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex h-10 items-center gap-3 rounded-lg text-sm outline-none transition-colors",
            "focus-visible:ring-2 focus-visible:ring-ring",
            rowClass,
            active
              ? "bg-primary/10 font-medium text-primary"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <Icon className="h-5 w-5 shrink-0" aria-hidden />
          <span className={cn("truncate", labelClass)}>{item.label}</span>
        </Link>
      </li>
    );
  };

  return (
    <aside
      aria-label="Member navigation"
      className={cn(
        "fixed inset-y-0 left-0 z-40 hidden w-12 flex-col border-r border-border bg-card md:flex",
        "transition-[width] duration-200 motion-reduce:transition-none",
        wide && "lg:w-64"
      )}
    >
      <div className={cn("flex h-16 shrink-0 items-center px-1.5", wide && "lg:px-4")}>
        <Link
          href={homeHref}
          aria-label="Sanative home"
          className={cn(
            "group flex h-9 w-9 items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring",
            wide && "lg:w-auto"
          )}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <Heart className="h-5 w-5" aria-hidden />
          </span>
          <span className={cn("font-serif text-xl text-foreground", labelClass)}>sanative</span>
        </Link>
      </div>

      <nav aria-label="Sections" className="flex-1 overflow-y-auto overflow-x-hidden px-1.5 py-2">
        <ul className="space-y-1">
          {accessPending
            ? [0, 1, 2, 3].map((row) => (
                <li key={row} aria-hidden className="flex h-10 items-center px-2">
                  <span className="h-5 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
                </li>
              ))
            : items.map(renderItem)}
        </ul>
        {!accessPending && secondaryItems.length > 0 && (
          <ul
            aria-label="More from Sanative"
            className="mt-2 space-y-1 border-t border-border pt-2"
          >
            {secondaryItems.map(renderItem)}
          </ul>
        )}
      </nav>

      <div className="shrink-0 space-y-1 border-t border-border px-1.5 py-2">
        <DropdownMenu>
          <div>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Profile and account"
                {...tipHandlers("Profile")}
                className={cn(
                  "flex h-11 w-full items-center gap-3 rounded-lg text-left text-sm outline-none transition-colors",
                  "focus-visible:ring-2 focus-visible:ring-ring",
                  rowClass,
                  wide && "lg:px-2",
                  profileActive ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
                )}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {memberInitials(user)}
                </span>
                <span className={cn("min-w-0 flex-1 truncate font-medium", labelClass)}>
                  {user?.firstName} {user?.lastName}
                </span>
                <ChevronsUpDown
                  className={cn("h-4 w-4 shrink-0 text-muted-foreground", labelClass)}
                  aria-hidden
                />
              </button>
            </DropdownMenuTrigger>
          </div>
          <DropdownMenuContent side="right" align="end" sideOffset={8} className="w-60 rounded-xl">
            <DropdownMenuLabel>
              <span className="block truncate text-foreground">
                {user?.firstName} {user?.lastName}
              </span>
              <span className="block truncate text-xs font-normal text-muted-foreground">
                {user?.email}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {PROFILE_ITEMS.map((item) => {
              const Icon = PROFILE_ICON[item.id];
              return (
                <DropdownMenuItem key={item.id} asChild>
                  <Link href={item.href} className="flex cursor-pointer items-center gap-2 rounded-lg">
                    <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
                    {item.label}
                  </Link>
                </DropdownMenuItem>
              );
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={logout}
              className="cursor-pointer rounded-lg text-destructive focus:bg-destructive/10 focus:text-destructive"
            >
              <LogOut className="mr-2 h-4 w-4" aria-hidden />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {!programRoute && (
          <button
            type="button"
            onClick={() => onCollapsedChange(!collapsed)}
            aria-pressed={collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            {...tipHandlers(collapsed ? "Expand sidebar" : "Collapse sidebar")}
            className={cn(
              "hidden h-9 w-full items-center gap-3 rounded-lg text-sm text-muted-foreground outline-none transition-colors lg:flex",
              "hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              collapsed ? "justify-center" : "px-3"
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-5 w-5 shrink-0" aria-hidden />
            ) : (
              <PanelLeftClose className="h-5 w-5 shrink-0" aria-hidden />
            )}
            <span className={collapsed ? "hidden" : "inline"}>Collapse</span>
          </button>
        )}
      </div>

      {tip && (
        <RailTip top={tip.top} className={tipClass}>
          {tip.label}
        </RailTip>
      )}
    </aside>
  );
}

/** Label that appears beside an icon when the sidebar is a narrow rail. */
function RailTip({
  children,
  top,
  className,
}: {
  children: React.ReactNode;
  top: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      style={{ top }}
      className={cn(
        "pointer-events-none fixed left-14 z-50 -translate-y-1/2 whitespace-nowrap rounded-md",
        "bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md",
        className
      )}
    >
      {children}
    </span>
  );
}
