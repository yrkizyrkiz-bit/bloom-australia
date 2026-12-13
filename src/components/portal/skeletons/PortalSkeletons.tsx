import { cn } from "@/lib/utils";

/**
 * Skeleton loaders that mirror the final layout, so a page keeps its shape
 * while data arrives instead of collapsing to a spinner.
 */

function Bone({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-slate-200/70 motion-reduce:animate-none", className)} />;
}

function SkeletonRegion({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={className}>
      {children}
      <span className="sr-only">{label}</span>
    </div>
  );
}

function CardBone({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("rounded-xl border border-border bg-card p-5", className)}>{children}</div>
  );
}

export function OverviewSkeleton() {
  return (
    <SkeletonRegion label="Loading your health overview" className="min-w-0 space-y-6">
      <Bone className="h-32 w-full rounded-3xl" />
      <Bone className="h-10 w-72 rounded-full" />
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <CardBone key={item} className="space-y-4">
            <Bone className="h-5 w-32" />
            <Bone className="h-24 w-full" />
            <Bone className="h-9 w-full" />
          </CardBone>
        ))}
      </div>
      <div className="space-y-4">
        <Bone className="h-6 w-40" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, item) => (
            <CardBone key={item} className="space-y-3 p-4">
              <div className="flex items-center gap-3">
                <Bone className="h-10 w-10 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Bone className="h-4 w-24" />
                  <Bone className="h-3 w-16" />
                </div>
                <Bone className="h-7 w-8" />
              </div>
              <Bone className="h-3 w-28" />
            </CardBone>
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

export function BiomarkerGridSkeleton({ cards = 9 }: { cards?: number }) {
  return (
    <SkeletonRegion label="Loading your biomarker results" className="space-y-6 sm:space-y-8">
      <div className="space-y-2">
        <Bone className="h-8 w-56" />
        <Bone className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[0, 1, 2, 3, 4].map((item) => (
          <CardBone key={item} className="space-y-2 p-4 text-center">
            <Bone className="mx-auto h-7 w-10" />
            <Bone className="mx-auto h-3 w-16" />
          </CardBone>
        ))}
      </div>
      <Bone className="h-12 w-full rounded-xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: cards }, (_, item) => (
          <CardBone key={item} className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-2">
                <Bone className="h-4 w-32" />
                <Bone className="h-3 w-12" />
              </div>
              <Bone className="h-5 w-20 rounded-full" />
            </div>
            <Bone className="h-7 w-24" />
            <Bone className="h-2 w-full rounded-full" />
          </CardBone>
        ))}
      </div>
    </SkeletonRegion>
  );
}

export function GoalsSkeleton() {
  return (
    <SkeletonRegion label="Loading your goals" className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Bone className="h-8 w-44" />
          <Bone className="h-4 w-72 max-w-full" />
        </div>
        <Bone className="h-10 w-32 rounded-full" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <CardBone key={item} className="space-y-2 p-4">
            <Bone className="h-7 w-10" />
            <Bone className="h-3 w-20" />
          </CardBone>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((item) => (
          <CardBone key={item} className="space-y-4">
            <div className="flex items-center justify-between">
              <Bone className="h-5 w-40" />
              <Bone className="h-5 w-20 rounded-full" />
            </div>
            <Bone className="h-2 w-full rounded-full" />
            <div className="flex justify-between">
              <Bone className="h-4 w-20" />
              <Bone className="h-4 w-20" />
            </div>
          </CardBone>
        ))}
      </div>
    </SkeletonRegion>
  );
}

export function ReportsSkeleton() {
  return (
    <SkeletonRegion label="Loading your reports" className="space-y-6">
      <div className="space-y-2">
        <Bone className="h-8 w-52" />
        <Bone className="h-4 w-80 max-w-full" />
      </div>
      <Bone className="h-10 w-80 max-w-full rounded-full" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <CardBone key={item} className="space-y-2 p-4">
            <Bone className="h-8 w-12" />
            <Bone className="h-3 w-24" />
          </CardBone>
        ))}
      </div>
      <CardBone className="space-y-3">
        {[0, 1, 2, 3, 4, 5].map((item) => (
          <div key={item} className="flex items-center gap-4">
            <Bone className="h-4 w-40" />
            <Bone className="h-4 flex-1" />
            <Bone className="h-5 w-20 rounded-full" />
          </div>
        ))}
      </CardBone>
    </SkeletonRegion>
  );
}

/** A heading and a stack of rows: Timeline, Records and similar list pages. */
export function ListPageSkeleton({ label, rows = 5 }: { label: string; rows?: number }) {
  return (
    <SkeletonRegion label={label} className="space-y-6">
      <div className="space-y-2">
        <Bone className="h-8 w-44" />
        <Bone className="h-4 w-80 max-w-full" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }, (_, item) => (
          <CardBone key={item} className="flex items-center gap-4 p-4">
            <Bone className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Bone className="h-4 w-48 max-w-full" />
              <Bone className="h-3 w-32" />
            </div>
            <Bone className="h-5 w-20 shrink-0 rounded-full" />
          </CardBone>
        ))}
      </div>
    </SkeletonRegion>
  );
}
