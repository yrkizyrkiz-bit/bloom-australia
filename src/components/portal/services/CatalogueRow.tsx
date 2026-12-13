"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * Full-width catalogue row shared by one-off services and membership programs:
 * 192px image, title, description, tag, price, and an action at the right.
 */
export function CatalogueRow({
  href,
  onNavigate,
  onActivate,
  scroll = true,
  media,
  title,
  description,
  tag,
  price,
  action,
}: {
  href: string;
  onNavigate?: () => void;
  /** Opens a panel in place. The row stays on this page. */
  onActivate?: () => void;
  scroll?: boolean;
  media: React.ReactNode;
  title: string;
  description: string;
  tag: string;
  price: string | null;
  action: string;
}) {
  const body = (
    <>
      <span className="relative block h-[192px] w-[192px] shrink-0 overflow-hidden rounded-[14px]">
        {media}
      </span>
      <span className="flex min-w-0 flex-1 flex-col py-1">
        <span className="text-lg font-semibold text-foreground">{title}</span>
        <span className="mt-1 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{description}</span>
        <span className="mt-2 text-xs text-muted-foreground">{tag}</span>
        {price ? (
          <span className="mt-auto hidden pt-4 text-sm font-medium text-foreground sm:block">{price}</span>
        ) : null}
      </span>
    </>
  );
  const bodyClass =
    "flex min-w-0 flex-col gap-4 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:pr-36";

  return (
    <li className="relative rounded-2xl border border-border bg-card p-3">
      {onActivate ? (
        <button type="button" onClick={onActivate} className={`${bodyClass} w-full`}>
          {body}
        </button>
      ) : (
        <Link href={href} scroll={scroll} onClick={onNavigate} className={bodyClass}>
          {body}
        </Link>
      )}
      <div className="mt-4 flex items-center justify-between gap-3 sm:mt-0">
        {price ? <span className="text-sm font-medium text-foreground sm:hidden">{price}</span> : <span />}
        {onActivate ? (
          <Button type="button" className="sm:absolute sm:bottom-4 sm:right-4" onClick={onActivate}>
            {action}
          </Button>
        ) : (
          <Button asChild className="sm:absolute sm:bottom-4 sm:right-4">
            <Link href={href} scroll={scroll} onClick={onNavigate}>
              {action}
            </Link>
          </Button>
        )}
      </div>
    </li>
  );
}

export function CatalogueIcon({ icon: Icon }: { icon: React.ComponentType<{ className?: string }> }) {
  return (
    <div
      className="flex h-full w-full items-center justify-center bg-[#e6ebe3]"
      aria-hidden
    >
      <Icon className="h-10 w-10 text-[#5c7a52]" />
    </div>
  );
}
