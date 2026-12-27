import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { prefetchPortalHome } from "@/lib/portal/home-client-cache";

/** Pages a member is most likely to open first after Home. */
export const MEMBER_WARM_ROUTES = [
  MEMBER_ROUTES.overview,
  MEMBER_ROUTES.biomarkers,
  MEMBER_ROUTES.timeline,
  MEMBER_ROUTES.plans,
  MEMBER_ROUTES.services,
  MEMBER_ROUTES.reports,
] as const;

const MEMBER_WARM_APIS = [
  "/api/portal/context",
  "/api/notifications",
  "/api/biomarkers/summary",
  "/api/portal/journey",
  "/api/portal/timeline",
  "/api/goals",
  "/api/portal/dexa/fulfilment",
  "/api/portal/vo2/fulfilment",
] as const;

type PrefetchRouter = {
  prefetch: (href: string) => void;
};

function prefetchRoutes(router: PrefetchRouter) {
  for (const href of MEMBER_WARM_ROUTES) {
    try {
      router.prefetch(href);
    } catch {
      /* prefetch is best-effort */
    }
  }
}

function warmApis() {
  for (const url of MEMBER_WARM_APIS) {
    void fetch(url, { cache: "no-store" }).catch(() => undefined);
  }
}

/**
 * After login, load the Home payload and compile the main member pages
 * so the first click is not a cold start.
 */
export async function warmMemberPortalAfterLogin(
  router?: PrefetchRouter,
  timeoutMs = 5000
): Promise<void> {
  if (router) prefetchRoutes(router);

  const work = Promise.allSettled([
    prefetchPortalHome(),
    fetch("/api/portal/context", { cache: "no-store" }),
    fetch("/api/notifications", { cache: "no-store" }),
  ]).then(() => undefined);

  await Promise.race([
    work,
    new Promise<void>((resolve) => {
      setTimeout(resolve, timeoutMs);
    }),
  ]);
}

/** Once the shell is up, compile the other main pages and their APIs. */
export function warmMemberPortalInShell(router: PrefetchRouter) {
  prefetchRoutes(router);

  let started = false;
  const startApis = () => {
    if (started) return;
    started = true;
    warmApis();
  };
  setTimeout(startApis, 400);
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(startApis, { timeout: 1500 });
  }
}
