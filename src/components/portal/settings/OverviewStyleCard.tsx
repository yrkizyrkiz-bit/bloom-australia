"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { useOverviewStyle } from "@/hooks/useOverviewStyle";
import type { OverviewStyle } from "@/lib/portal/overview-style";
import { cn } from "@/lib/utils";

const OPTIONS: { id: OverviewStyle; label: string; detail: string }[] = [
  { id: "light", label: "Light", detail: "Cream, sage, and forest" },
  { id: "dark", label: "Dark", detail: "Charcoal, Virgin red, and teal" },
];

export function OverviewStyleCard() {
  const { user } = useAuth();
  const [style, setStyle] = useOverviewStyle(user?.id);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Portal style</CardTitle>
        <CardDescription>Choose Light or Dark for every page in the member portal on this device.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Portal style">
          {OPTIONS.map((option) => {
            const selected = style === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setStyle(option.id)}
                className={cn(
                  "rounded-2xl border px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected
                    ? "border-[#34412f] bg-[#34412f] text-white"
                    : "border-border bg-muted/40 text-foreground hover:bg-muted"
                )}
              >
                <span className="block text-sm font-medium">{option.label}</span>
                <span className={cn("mt-0.5 block text-xs", selected ? "text-white/75" : "text-muted-foreground")}>
                  {option.detail}
                </span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
