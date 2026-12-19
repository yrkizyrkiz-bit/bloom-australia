"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface WideTableProps {
  /** What the table holds, read out when the area is one a person has to scroll. */
  label: string;
  className?: string;
  children: React.ReactNode;
}

// Once the table has been scrolled, a soft edge shows that columns pass under the first one.
const PINNED =
  "sticky left-0 z-[1] bg-card group-data-[scrolled=true]/wide:shadow-[6px_0_6px_-6px_rgba(0,0,0,0.3)]";

/**
 * The first column of a table inside a WideTable: it stays put while the rest scrolls,
 * so each number keeps its row name. The background has to be solid.
 */
export const WIDE_TABLE_FIRST_COLUMN = PINNED;

/** The same, for a row tinted with `bg-muted/40`: the tint is laid over the solid colour. */
export const WIDE_TABLE_FIRST_COLUMN_TINTED = `${PINNED} bg-[linear-gradient(hsl(var(--muted)/0.4),hsl(var(--muted)/0.4))]`;

/**
 * A table that may be wider than a phone screen.
 * It scrolls sideways inside its own box. When there is more to see, the edge fades and a line
 * says so, so a column is never cut off without a cue.
 */
export function WideTable({ label, className, children }: WideTableProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ scrolls: false, left: false, right: false });

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const measure = () => {
      const scrolls = element.scrollWidth > element.clientWidth + 1;
      const left = element.scrollLeft > 1;
      const right = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
      setMore((current) =>
        current.scrolls === scrolls && current.left === left && current.right === right
          ? current
          : { scrolls, left, right }
      );
    };
    measure();
    element.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => {
      element.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, []);

  return (
    // min-w-0 keeps this box to the width it is given inside a grid or flex parent.
    // Without it the box grows to the table's width and the table is cut off instead of scrolling.
    <div className={cn("min-w-0", className)}>
      <div className="relative">
        <div
          ref={scroller}
          role={more.scrolls ? "region" : undefined}
          aria-label={more.scrolls ? label : undefined}
          tabIndex={more.scrolls ? 0 : undefined}
          data-scrolled={more.left}
          className="group/wide overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {children}
        </div>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-y-0 right-0 z-[2] w-8 bg-gradient-to-l from-card to-transparent transition-opacity motion-reduce:transition-none",
            more.right ? "opacity-100" : "opacity-0"
          )}
        />
      </div>
      {more.scrolls && (
        <p className="mt-2 text-xs text-muted-foreground">Scroll sideways to see every column.</p>
      )}
    </div>
  );
}
