"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Gift, Link2, Mail, Share2, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import {
  buildInviteLink,
  shareEmailHref,
  shareMessage,
  SHARE_TITLE,
  type ReferralSummary,
} from "@/lib/portal/referral";

const DESCRIPTION =
  "Know someone who would like to keep on top of their health? Send them your personal link.";

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "unavailable" }
  | { status: "ready"; referral: ReferralSummary };

function useReferral() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    // POST: the link is created the first time the member opens this page.
    fetch("/api/portal/referral", { method: "POST", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 403) return setState({ status: "unavailable" });
        if (!response.ok) return setState({ status: "error" });
        const body = (await response.json()) as { referral?: ReferralSummary | null };
        setState(body.referral ? { status: "ready", referral: body.referral } : { status: "error" });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ status: "error" });
      });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry };
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the older method.
  }
  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand("copy");
    field.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Refer a friend: the member's personal link and how many friends have joined. */
export function ReferView() {
  const { state, retry } = useReferral();
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (state.status === "loading") return <ListPageSkeleton label="Loading your link" rows={3} />;

  if (state.status === "unavailable") {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="Refer a friend" description={DESCRIPTION} />
        <PortalEmptyState
          icon={Gift}
          title="Referrals are for member accounts"
          message="This account is a staff account, so it does not have a personal link."
        />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="Refer a friend" description={DESCRIPTION} />
        <PortalErrorState title="We could not load your link" onRetry={retry} />
      </div>
    );
  }

  const { referral } = state;
  const link = buildInviteLink(window.location.origin, referral.code);

  const copy = async () => {
    if (await copyText(link)) {
      setCopied(true);
      toast.success("Link copied");
    } else {
      toast.error("We could not copy the link. Select it and copy it by hand.");
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: SHARE_TITLE, text: shareMessage(link), url: link });
    } catch {
      // The member closed the share sheet. Nothing to do.
    }
  };

  return (
    <div className="space-y-6">
      <PortalPageHeader title="Refer a friend" description={DESCRIPTION} />

      <section
        aria-labelledby="refer-link-heading"
        className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Link2 className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 id="refer-link-heading" className="text-base font-semibold text-foreground">
              Your personal link
            </h2>
            <p className="text-sm text-muted-foreground">It is yours alone and does not expire.</p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            readOnly
            value={link}
            aria-label="Your personal link"
            onFocus={(event) => event.currentTarget.select()}
            className="h-11 min-w-0 flex-1 rounded-full border border-input bg-background px-4 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="button" className="h-11 rounded-full px-5" onClick={copy}>
            {copied ? (
              <Check className="mr-2 h-4 w-4" aria-hidden />
            ) : (
              <Copy className="mr-2 h-4 w-4" aria-hidden />
            )}
            {copied ? "Copied" : "Copy link"}
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          {canShare && (
            <Button type="button" variant="outline" className="h-11 rounded-full px-5" onClick={share}>
              <Share2 className="mr-2 h-4 w-4" aria-hidden />
              Share
            </Button>
          )}
          <Button asChild variant="outline" className="h-11 rounded-full px-5">
            <a href={shareEmailHref(link)}>
              <Mail className="mr-2 h-4 w-4" aria-hidden />
              Send by email
            </a>
          </Button>
        </div>
      </section>

      <section
        aria-labelledby="refer-joined-heading"
        className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Users className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 id="refer-joined-heading" className="text-base font-semibold text-foreground">
              Friends who have joined
            </h2>
            <p className="text-sm text-muted-foreground">
              Counted when someone creates an account after opening your link.
            </p>
          </div>
        </div>

        <p className="text-4xl font-semibold tabular-nums text-foreground">
          {referral.joinedCount}
          <span className="ml-2 text-base font-normal text-muted-foreground">
            {referral.joinedCount === 1 ? "friend" : "friends"}
          </span>
        </p>

        {referral.joined.length > 0 ? (
          <ul className="divide-y divide-border rounded-xl border border-border text-sm">
            {referral.joined.map((month) => (
              <li key={month.monthKey} className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="text-foreground">{month.monthLabel}</span>
                <span className="tabular-nums text-muted-foreground">
                  {month.count} {month.count === 1 ? "friend" : "friends"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            No one has joined through your link yet. It will show here when they do.
          </p>
        )}
      </section>

      <section className="flex items-start gap-3 rounded-2xl border border-border bg-muted/40 p-5 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
        <p>
          Your link carries a code and nothing else. The person you send it to sees nothing about
          you or your health. We show you how many friends joined and in which month, not their
          names or anything they do at Sanative.
        </p>
      </section>
    </div>
  );
}
