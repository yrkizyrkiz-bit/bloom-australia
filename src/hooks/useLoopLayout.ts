"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  LOOP_RELEASE,
  isLoopLayoutEnabled,
  loopPreviewFromSearch,
  readLoopPreview,
  subscribeLoopPreview,
  writeLoopPreview,
} from "@/lib/portal/loop-release";

/** True when this member should see the loop layout on Home, Journey and the menu. */
export function useLoopLayout(): boolean {
  useEffect(() => {
    if (LOOP_RELEASE !== "preview") return;
    const choice = loopPreviewFromSearch(window.location.search);
    if (choice !== null) writeLoopPreview(choice);
  }, []);

  const previewOptIn = useSyncExternalStore(
    subscribeLoopPreview,
    () => readLoopPreview(),
    () => false
  );
  return isLoopLayoutEnabled(LOOP_RELEASE, previewOptIn);
}
