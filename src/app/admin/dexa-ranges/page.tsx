"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DexaRangeRow } from "@/lib/dexa/spec-ranges";

interface Config {
  proteinGPerKg: number;
  cardioMinPerWeek: number;
  calciumMgPerDay: number;
  vitaminDIuPerDay: number;
}

/** Admin editor for DEXA status bands and the clinical coefficients used in drafts. */
export default function DexaRangesPage() {
  const [ranges, setRanges] = useState<DexaRangeRow[]>([]);
  const [config, setConfig] = useState<Config | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const load = async () => {
    const response = await fetch("/api/admin/dexa/ranges", { cache: "no-store" });
    if (!response.ok) {
      setError("We could not load the DEXA ranges");
      return;
    }
    const body = (await response.json()) as { ranges: DexaRangeRow[]; config: Config };
    setRanges(body.ranges);
    setConfig(body.config);
  };

  useEffect(() => {
    void load();
  }, []);

  const saveRange = async (row: DexaRangeRow) => {
    setSaving(`${row.metricKey}-${row.sex}`);
    setError(null);
    try {
      const response = await fetch("/api/admin/dexa/ranges", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(row),
      });
      if (!response.ok) throw new Error("save failed");
      await load();
    } catch {
      setError("We could not save that range");
    } finally {
      setSaving(null);
    }
  };

  const saveConfig = async () => {
    if (!config) return;
    setSaving("config");
    try {
      const response = await fetch("/api/admin/dexa/ranges", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      if (!response.ok) throw new Error("save failed");
      await load();
    } catch {
      setError("We could not save the clinical coefficients");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl text-foreground">DEXA ranges</h1>
        <p className="mt-1 text-muted-foreground">
          Status labels and range bars read these bands. Body-composition cut-offs are seed values until the clinical lead signs them off.
        </p>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {config && (
        <div className="grid gap-3 rounded-xl border p-4 sm:grid-cols-4">
          {(
            [
              ["proteinGPerKg", "Protein g/kg"],
              ["cardioMinPerWeek", "Cardio min/week"],
              ["calciumMgPerDay", "Calcium mg/day"],
              ["vitaminDIuPerDay", "Vitamin D IU/day"],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="space-y-1.5">
              <Label htmlFor={key}>{label}</Label>
              <Input
                id={key}
                type="number"
                value={config[key]}
                onChange={(event) => setConfig({ ...config, [key]: Number(event.target.value) })}
              />
            </div>
          ))}
          <Button type="button" onClick={() => void saveConfig()} disabled={saving !== null}>
            Save coefficients
          </Button>
        </div>
      )}
      <div className="space-y-4">
        {ranges.map((row) => (
          <div key={`${row.metricKey}-${row.sex}-${row.ageMin}`} className="rounded-xl border p-4">
            <p className="font-medium">
              {row.metricKey} · {row.sex} · ages {row.ageMin}–{row.ageMax}
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {row.segments.map((segment, index) => (
                <div key={`${segment.status}-${index}`} className="grid grid-cols-3 gap-2 text-sm">
                  <span className="self-center">{segment.status.replaceAll("_", " ")}</span>
                  <Input
                    type="number"
                    placeholder="min"
                    value={segment.min ?? ""}
                    onChange={(event) => {
                      const next = ranges.map((entry) =>
                        entry === row
                          ? {
                              ...entry,
                              segments: entry.segments.map((item, position) =>
                                position === index
                                  ? { ...item, min: event.target.value === "" ? undefined : Number(event.target.value) }
                                  : item
                              ),
                            }
                          : entry
                      );
                      setRanges(next);
                    }}
                  />
                  <Input
                    type="number"
                    placeholder="max"
                    value={segment.max ?? ""}
                    onChange={(event) => {
                      const next = ranges.map((entry) =>
                        entry === row
                          ? {
                              ...entry,
                              segments: entry.segments.map((item, position) =>
                                position === index
                                  ? { ...item, max: event.target.value === "" ? undefined : Number(event.target.value) }
                                  : item
                              ),
                            }
                          : entry
                      );
                      setRanges(next);
                    }}
                  />
                </div>
              ))}
            </div>
            <Button type="button" className="mt-3" variant="outline" onClick={() => void saveRange(row)} disabled={saving !== null}>
              Save band
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
