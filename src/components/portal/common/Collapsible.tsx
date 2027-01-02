"use client";

import { useState, type ReactNode } from "react";

/**
 * One folded section: a title, a line under it, and "Open" or "Close".
 * It remembers whether the member opened it while they stay on the page.
 */
export function Collapsible({
  title,
  description,
  defaultOpen = false,
  children,
}: {
  title: string;
  description?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-xl border border-border bg-card"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl p-5 outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]">
        <span>
          <span className="block font-serif text-xl text-foreground">{title}</span>
          {description ? <span className="mt-1 block text-sm text-muted-foreground">{description}</span> : null}
        </span>
        <span className="shrink-0 text-sm font-medium text-primary">{open ? "Close" : "Open"}</span>
      </summary>
      <div className="space-y-6 border-t border-border p-5">{children}</div>
    </details>
  );
}
