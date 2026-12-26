"use client";

import Link from "next/link";
import { ChevronRight, LogOut } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { mobileNavLabel, PROFILE_ITEMS, type NavItem } from "@/lib/portal/navigation";
import { PROFILE_ICON, SECTION_ICON } from "./nav-icons";
import { memberInitials, type MemberNav } from "./useMemberNav";

interface MemberMoreSheetProps {
  nav: MemberNav;
  /** Destinations to list above the profile entries. */
  destinations: NavItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Bottom sheet for phones: the destinations that have no tab of their own,
 * then the profile entries and Sign out.
 */
export function MemberMoreSheet({ nav, destinations, open, onOpenChange }: MemberMoreSheetProps) {
  const { user, activeSection, pathname, logout } = nav;
  const close = () => onOpenChange(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[85vh] overflow-y-auto rounded-t-2xl border-border bg-card p-0 safe-area-bottom"
      >
        <SheetHeader className="flex-row items-center gap-3 space-y-0 border-b border-border px-5 py-4 text-left">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            {memberInitials(user)}
          </span>
          <div className="min-w-0">
            <SheetTitle className="truncate text-base text-foreground">
              {user?.firstName} {user?.lastName}
            </SheetTitle>
            <SheetDescription className="truncate text-xs text-muted-foreground">
              {user?.email}
            </SheetDescription>
          </div>
        </SheetHeader>

        <nav aria-label="More destinations" className="px-3 py-3">
          {destinations.length > 0 && (
            <ul className="space-y-1">
              {destinations.map((item) => {
                const Icon = SECTION_ICON[item.id as keyof typeof SECTION_ICON];
                const active = activeSection === item.id;
                return (
                  <li key={item.id}>
                    <SheetRow
                      href={item.href}
                      onNavigate={close}
                      active={active}
                      icon={<Icon className="h-5 w-5 shrink-0" aria-hidden />}
                      label={mobileNavLabel(item)}
                      description={item.description}
                    />
                  </li>
                );
              })}
            </ul>
          )}

          <ul
            className={cn(
              "space-y-1",
              destinations.length > 0 && "mt-3 border-t border-border pt-3"
            )}
          >
            {PROFILE_ITEMS.map((item) => {
              const Icon = PROFILE_ICON[item.id];
              return (
                <li key={item.id}>
                  <SheetRow
                    href={item.href}
                    onNavigate={close}
                    active={pathname === item.href}
                    icon={<Icon className="h-5 w-5 shrink-0" aria-hidden />}
                    label={item.label}
                  />
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={() => {
                  close();
                  logout();
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-destructive outline-none transition-colors hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <LogOut className="h-5 w-5 shrink-0" aria-hidden />
                Sign out
              </button>
            </li>
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}

function SheetRow({
  href,
  onNavigate,
  active,
  icon,
  label,
  description,
}: {
  href: string;
  onNavigate: () => void;
  active: boolean;
  icon: React.ReactNode;
  label: string;
  description?: string;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        active ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
      )}
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {description && (
          <span className="block truncate text-xs text-muted-foreground">{description}</span>
        )}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}
