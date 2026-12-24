"use client";

import { StatusChip } from "@netrics/ui/components/status-chip";
import { Tooltip } from "@netrics/ui/components/tooltip";

import { useLocale, useT } from "@/lib/i18n/client";

/** "Office wall and Kitchen": the screens' names in the reader's language. */
export function useScreenList(screens: readonly string[]): string {
  const locale = useLocale();
  return new Intl.ListFormat(locale, {
    style: "long",
    type: "conjunction",
  }).format(screens);
}

/** "Live on 2 screens" or "Not on any screen" (the bar's and the menu's). */
export function useLiveLine(screens: readonly string[]): {
  text: string;
  names: string;
} {
  const t = useT("studio.status");
  const bar = useT("studio.bar");
  const names = useScreenList(screens);
  return {
    text:
      screens.length === 0
        ? t("notLive")
        : bar("liveCount", { count: screens.length }),
    names: screens.length === 0 ? "" : t("liveOn", { screens: names }),
  };
}

/**
 * Which paired screens show this dashboard (its saved version), in the
 * Studio's bar from 1,280 px: "Live on 2 screens" (ok) or "Not on any
 * screen" (neutral); the screens' names in its tooltip and, for screen
 * readers, in the chip itself.
 */
export function LiveIndicator({ screens }: { screens: readonly string[] }) {
  const { text, names } = useLiveLine(screens);
  const chip = (
    <StatusChip tone={screens.length > 0 ? "ok" : "neutral"}>
      {text}
      {names ? <span className="sr-only">: {names}</span> : null}
    </StatusChip>
  );
  return names ? <Tooltip content={names}>{chip}</Tooltip> : chip;
}
