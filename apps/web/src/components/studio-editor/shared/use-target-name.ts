"use client";

import { useCallback } from "react";

import { useT } from "@/lib/i18n/client";
import { formatRatio, type PreviewTarget } from "@/lib/studio-formats";

/**
 * "TV" and "16:9", or "Phone" and "Scroll view". The names come from the
 * one catalog New dashboard's format cards read too (`formatNames`,
 * #1220), so a format has one name everywhere.
 */
export function useTargetName(): (target: PreviewTarget) => {
  name: string;
  ratio: string;
} {
  const name = useT("formatNames");
  const t = useT("studio.formats");
  return useCallback(
    (target) => ({
      name: name(target),
      ratio: target === "scroll" ? t("scrollRatio") : formatRatio(target),
    }),
    [name, t],
  );
}
