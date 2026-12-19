"use client";

import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useOverviewStyle } from "@/hooks/useOverviewStyle";
import { applyPortalStyle, clearPortalStyle } from "@/lib/portal/overview-style";

/** Keeps the member portal on the Light or Dark style chosen in Settings. */
export function PortalThemeSync() {
  const { user } = useAuth();
  const [style] = useOverviewStyle(user?.id);

  useEffect(() => {
    if (!user?.id) return;
    applyPortalStyle(style);
  }, [style, user?.id]);

  useEffect(() => {
    return () => clearPortalStyle();
  }, []);

  return null;
}
