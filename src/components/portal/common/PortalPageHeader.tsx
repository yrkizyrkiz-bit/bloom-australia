import { cn } from "@/lib/utils";

interface PortalPageHeaderProps {
  title: string;
  description?: React.ReactNode;
  /** Buttons that belong to the whole page. */
  actions?: React.ReactNode;
  className?: string;
}

/** The title block at the top of a member page. */
export function PortalPageHeader({ title, description, actions, className }: PortalPageHeaderProps) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-4", className)}>
      <div className="min-w-0 space-y-1">
        <h1 className="font-serif text-2xl text-foreground sm:text-3xl">{title}</h1>
        {description && (
          <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
