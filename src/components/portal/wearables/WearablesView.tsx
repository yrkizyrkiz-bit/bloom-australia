"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Footprints,
  HeartPulse,
  Loader2,
  Moon,
  Plus,
  ShieldCheck,
  Unplug,
  Watch,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { SHORT_MONTHS } from "@/lib/portal/date-labels";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { WEARABLES_CONSENT_LABEL, WEARABLES_CONSENT_POINTS } from "@/lib/wearables/consent";
import { connectReturnNotice } from "@/lib/wearables/connect-flow";
import { isTrustedLinkUrl } from "@/lib/wearables/link-url";
import type { WearablesState } from "@/lib/wearables/service";
import {
  chartBarHeights,
  formatSleep,
  formatSteps,
  type ConnectedDevice,
  type WearableDay,
  type WearableMetric,
  type WearableSummary,
} from "@/lib/wearables/summary";

const DESCRIPTION = "Steps, resting heart rate and sleep from the devices you choose to connect.";
const GENERIC_ERROR = "Something went wrong. Please try again.";

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "unavailable" }
  | { status: "ready"; wearables: WearablesState };

function useWearables() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/portal/wearables", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 403) return setState({ status: "unavailable" });
        if (!response.ok) return setState({ status: "error" });
        const body = (await response.json()) as { wearables?: WearablesState };
        setState(body.wearables ? { status: "ready", wearables: body.wearables } : { status: "error" });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ status: "error" });
      });
    return () => controller.abort();
  }, [attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, reload };
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body.error === "string" && body.error ? body.error : GENERIC_ERROR;
  } catch {
    return GENERIC_ERROR;
  }
}

/** Wearables: consent, connected devices and the last seven days. */
export function WearablesView() {
  const { state, reload } = useWearables();
  const router = useRouter();
  const pathname = usePathname() || "";

  // Coming back from the device sign-in page: tidy the address and say how it went.
  const returnHandled = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined" || returnHandled.current) return;
    const notice = connectReturnNotice(window.location.search);
    if (!notice) return;
    returnHandled.current = true;
    router.replace(pathname, { scroll: false });
    if (notice.tone === "success") toast.success(notice.message);
    else if (notice.tone === "error") toast.error(notice.message);
    else if (notice.tone === "info") toast.message(notice.message);
  }, [pathname, router]);

  if (state.status === "loading") return <ListPageSkeleton label="Loading your wearables" rows={4} />;

  if (state.status === "unavailable") {
    return (
      <Frame>
        <PortalEmptyState
          icon={Watch}
          title="Wearables are for member accounts"
          message="This account is a staff account, so it cannot connect a device."
        />
      </Frame>
    );
  }

  if (state.status === "error") {
    return (
      <Frame>
        <PortalErrorState title="We could not load your wearables" onRetry={reload} />
      </Frame>
    );
  }

  const { wearables } = state;

  if (!wearables.enabled) {
    return (
      <Frame>
        <PortalEmptyState
          icon={Watch}
          title="Device connections are not available yet"
          message="Connecting a watch, ring or tracker is not switched on yet. Nothing is being collected from any device."
        />
      </Frame>
    );
  }

  if (!wearables.consented) {
    return (
      <Frame>
        <ConsentCard onAgreed={reload} />
      </Frame>
    );
  }

  return (
    <Frame>
      {wearables.degraded && (
        <p
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          The device service is slow to respond, so some readings may be missing. Try again in a
          few minutes.
        </p>
      )}
      <Devices devices={wearables.devices} onChanged={reload} />
      {wearables.summary ? (
        <Readings summary={wearables.summary} />
      ) : (
        wearables.devices.some((device) => device.connected) && <WaitingForReadings />
      )}
      <SmallPrint onWithdrawn={reload} />
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <PortalPageHeader title="Wearables" description={DESCRIPTION} />
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Consent                                                             */
/* ------------------------------------------------------------------ */

function ConsentCard({ onAgreed }: { onAgreed: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!agreed || saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/portal/wearables/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accepted: true }),
      });
      if (!response.ok) {
        toast.error(await errorMessage(response));
        return;
      }
      onAgreed();
    } catch {
      toast.error(GENERIC_ERROR);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="wearables-consent-heading"
      className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <ShieldCheck className="h-5 w-5" aria-hidden />
        </span>
        <h2 id="wearables-consent-heading" className="text-lg font-semibold text-foreground">
          Before you connect a device
        </h2>
      </div>

      <ul className="space-y-3 text-sm text-muted-foreground">
        {WEARABLES_CONSENT_POINTS.map((point) => (
          <li key={point} className="flex gap-3">
            <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            <span>{point}</span>
          </li>
        ))}
      </ul>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-4 text-sm text-foreground">
        <Checkbox
          checked={agreed}
          onCheckedChange={(value) => setAgreed(value === true)}
          className="mt-0.5"
          aria-describedby="wearables-consent-heading"
        />
        <span>{WEARABLES_CONSENT_LABEL}</span>
      </label>

      <Button type="button" className="rounded-full" disabled={!agreed || saving} onClick={submit}>
        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />}
        Agree and continue
      </Button>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Devices                                                             */
/* ------------------------------------------------------------------ */

function formatConnectedOn(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function Devices({ devices, onChanged }: { devices: ConnectedDevice[]; onChanged: () => void }) {
  const [connecting, setConnecting] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<ConnectedDevice | null>(null);
  const [removing, setRemoving] = useState(false);

  const connect = async () => {
    if (connecting) return;
    setConnecting(true);
    try {
      const response = await fetch("/api/portal/wearables/connect", { method: "POST" });
      if (!response.ok) {
        toast.error(await errorMessage(response));
        setConnecting(false);
        return;
      }
      const body = (await response.json()) as { url?: unknown };
      if (!isTrustedLinkUrl(body.url)) {
        toast.error(GENERIC_ERROR);
        setConnecting(false);
        return;
      }
      // Leaves Sanative for the device sign-in page; the button stays busy until then.
      window.location.assign(body.url);
    } catch {
      toast.error(GENERIC_ERROR);
      setConnecting(false);
    }
  };

  const remove = async () => {
    if (!pendingRemoval || removing) return;
    setRemoving(true);
    try {
      const response = await fetch(
        `/api/portal/wearables/connect?provider=${encodeURIComponent(pendingRemoval.slug)}`,
        { method: "DELETE" }
      );
      if (!response.ok) {
        toast.error(await errorMessage(response));
        return;
      }
      toast.success(`${pendingRemoval.name} disconnected`);
      setPendingRemoval(null);
      onChanged();
    } catch {
      toast.error(GENERIC_ERROR);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <section
      aria-labelledby="wearables-devices-heading"
      className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="wearables-devices-heading" className="text-base font-semibold text-foreground">
          Connected devices
        </h2>
        <Button type="button" className="h-11 rounded-full px-5" disabled={connecting} onClick={connect}>
          {connecting ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
          ) : (
            <Plus className="mr-2 h-4 w-4" aria-hidden />
          )}
          Connect a device
        </Button>
      </div>

      {devices.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing connected yet. Choose Connect a device, pick the brand you use and sign in to it.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {devices.map((device) => {
            const since = formatConnectedOn(device.connectedOn);
            return (
              <li key={device.slug} className="flex items-center gap-3 px-4 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <Watch className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{device.name}</p>
                  <p className="text-xs text-muted-foreground">
                    <span>{device.connected ? "Connected" : "Needs reconnecting"}</span>
                    {since && (
                      <span className="block sm:inline">
                        <span className="hidden sm:inline"> · </span>
                        Added {since}
                      </span>
                    )}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 shrink-0 rounded-full px-3 text-muted-foreground hover:text-destructive"
                  onClick={() => setPendingRemoval(device)}
                >
                  <Unplug className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                  Disconnect
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs text-muted-foreground">
        The next screen lists the brands you can link, such as Garmin, Oura, Polar and Withings.
        Apple Watch and Android Health Connect need a phone app, which Sanative does not have yet.
      </p>

      <Dialog open={Boolean(pendingRemoval)} onOpenChange={(open) => !open && !removing && setPendingRemoval(null)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Disconnect {pendingRemoval?.name}?</DialogTitle>
            <DialogDescription>
              Sanative stops reading from this device straight away. You can connect it again
              whenever you like.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              disabled={removing}
              onClick={() => setPendingRemoval(null)}
            >
              Keep connected
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="rounded-full"
              disabled={removing}
              onClick={remove}
            >
              {removing && <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />}
              Disconnect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Readings                                                            */
/* ------------------------------------------------------------------ */

function WaitingForReadings() {
  return (
    <p className="rounded-xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
      Waiting for your first readings. They usually arrive within a few hours of connecting.
    </p>
  );
}

function Readings({ summary }: { summary: WearableSummary }) {
  if (!summary.hasAnyData) return <WaitingForReadings />;
  return (
    <section aria-labelledby="wearables-readings-heading" className="space-y-3">
      <h2 id="wearables-readings-heading" className="text-base font-semibold text-foreground">
        Last 7 days
      </h2>
      <div className="grid gap-4 md:grid-cols-3">
        <MetricCard
          icon={Footprints}
          title="Steps"
          unit="steps"
          metric={summary.steps}
          days={summary.days}
          pick={(day) => day.steps}
          format={formatSteps}
          fromZero
        />
        <MetricCard
          icon={HeartPulse}
          title="Resting heart rate"
          unit="beats per minute"
          metric={summary.restingHeartRate}
          days={summary.days}
          pick={(day) => day.restingHeartRate}
          format={(value) => (value === null ? "" : String(Math.round(value)))}
          fromZero={false}
        />
        <MetricCard
          icon={Moon}
          title="Sleep"
          unit=""
          metric={summary.sleepMinutes}
          days={summary.days}
          pick={(day) => day.sleepMinutes}
          format={formatSleep}
          fromZero
        />
      </div>
    </section>
  );
}

function MetricCard({
  icon: Icon,
  title,
  unit,
  metric,
  days,
  pick,
  format,
  fromZero,
}: {
  icon: LucideIcon;
  title: string;
  unit: string;
  metric: WearableMetric;
  days: WearableDay[];
  pick: (day: WearableDay) => number | null;
  format: (value: number | null) => string;
  fromZero: boolean;
}) {
  const values = days.map(pick);
  const heights = chartBarHeights(values, { fromZero });
  const latestDay = days.find((day) => day.date === metric.latestDate) ?? null;

  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <Icon className="h-4 w-4" aria-hidden />
        {title}
      </div>

      {metric.latest === null ? (
        <p className="text-sm text-muted-foreground">No readings in the last 7 days.</p>
      ) : (
        <>
          <div>
            <p className="text-3xl font-semibold tabular-nums text-foreground">
              {format(metric.latest)}
              {unit && <span className="ml-1.5 text-sm font-normal text-muted-foreground">{unit}</span>}
            </p>
            <p className="text-xs text-muted-foreground">
              {latestDay ? latestDay.label : "Latest reading"}
              {metric.average !== null && metric.daysWithData > 1
                ? ` · average ${format(metric.average)} over ${metric.daysWithData} days`
                : ""}
            </p>
          </div>

          <div aria-hidden className="flex h-24 items-end gap-1.5">
            {days.map((day, index) => {
              const height = heights[index];
              return (
                <div key={day.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <div className="flex w-full flex-1 items-end">
                    <div
                      className={cn(
                        "w-full rounded-t-md",
                        height === null ? "h-px bg-border" : "bg-primary/70",
                        day.date === metric.latestDate && "bg-primary"
                      )}
                      style={height === null ? undefined : { height: `${height}%` }}
                    />
                  </div>
                  <span className="text-[10px] leading-none text-muted-foreground">{day.weekday}</span>
                </div>
              );
            })}
          </div>

          <ul className="sr-only">
            {days.map((day, index) => (
              <li key={day.date}>
                {day.label}: {values[index] === null ? "no reading" : `${format(values[index])} ${unit}`}
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Small print                                                         */
/* ------------------------------------------------------------------ */

function SmallPrint({ onWithdrawn }: { onWithdrawn: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);

  const withdraw = async () => {
    if (working) return;
    setWorking(true);
    try {
      const response = await fetch("/api/portal/wearables/consent", { method: "DELETE" });
      if (!response.ok) {
        toast.error(await errorMessage(response));
        return;
      }
      const body = (await response.json()) as { allDisconnected?: boolean };
      if (body.allDisconnected === false) {
        toast.message(
          "Consent withdrawn. We could not finish disconnecting everything automatically, so please message your care team and we will complete it for you."
        );
      } else {
        toast.success("Consent withdrawn and devices disconnected.");
      }
      setConfirming(false);
      onWithdrawn();
    } catch {
      toast.error(GENERIC_ERROR);
    } finally {
      setWorking(false);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-muted/40 p-5 text-sm text-muted-foreground">
      <p>
        Wearable readings are a guide to your day-to-day habits. They are not medical-grade
        measurements, they are not used to diagnose or treat anything, and they can differ between
        devices. If a reading worries you, talk to your doctor or message your care team.
      </p>
      <p>
        Readings are shown as they arrive from your device and are not added to your health
        record.
      </p>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="inline-flex min-h-11 items-center rounded-md text-left font-medium text-foreground underline underline-offset-4 outline-none hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
      >
        Withdraw consent and disconnect everything
      </button>

      <Dialog open={confirming} onOpenChange={(open) => !open && !working && setConfirming(false)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Withdraw consent?</DialogTitle>
            <DialogDescription>
              Every device is disconnected, your account with the connection service is closed
              and Sanative stops reading from them. You can agree again later if you change your
              mind.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              disabled={working}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="rounded-full"
              disabled={working}
              onClick={withdraw}
            >
              {working && <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />}
              Withdraw consent
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
