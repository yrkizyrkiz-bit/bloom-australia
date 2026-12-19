"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  readOverviewStyle,
  subscribeOverviewStyle,
  writeOverviewStyle,
  type OverviewStyle,
} from "@/lib/portal/overview-style";

/** The member's portal Light or Dark choice, remembered on this device. */
export function useOverviewStyle(memberId: string | null | undefined) {
  const style = useSyncExternalStore(
    subscribeOverviewStyle,
    () => readOverviewStyle(memberId),
    () => "light" as const
  );
  const setStyle = useCallback(
    (next: OverviewStyle) => {
      writeOverviewStyle(memberId, next);
    },
    [memberId]
  );
  return [style, setStyle] as const;
}
