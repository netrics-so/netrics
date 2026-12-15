"use client";

import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";

import { TextWithTime } from "@/components/page/text-with-time";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useT } from "@/lib/i18n/client";
import type { ScreenState } from "@/lib/screens";

const TONES: Record<ScreenState, StatusTone> = {
  online: "ok",
  offline: "error",
  // A handheld that is not open now is not a problem.
  away: "neutral",
  revoked: "neutral",
};

/**
 * A screen's state as a StatusChip, in the words every Build page uses
 * (spec "Copy principles"): Online, Offline, "Last opened 2 hours ago"
 * for an iPad or iPhone that is not open now (the time a RelativeTime,
 * the absolute time as its title), Revoked.
 */
export function ScreenStatusChip({
  state,
  lastSeenAt,
  locale,
}: {
  state: ScreenState;
  lastSeenAt: string | null;
  locale: string;
}) {
  const t = useT("screens");
  return (
    <StatusChip tone={TONES[state]}>
      {state === "away" ? (
        lastSeenAt === null ? (
          t("status.neverOpened")
        ) : (
          <TextWithTime
            format={(slot) => t("status.lastOpened", { time: slot })}
            value={lastSeenAt}
            locale={locale}
          />
        )
      ) : (
        t(`status.${state}`)
      )}
    </StatusChip>
  );
}

/**
 * The longest relative words a time can take ("vor 6.666 Tagen", 15
 * characters; RELATIVE_TIME_LEAST_WIDTH has the measurements), as a
 * stand-in for the time in "Last opened {time}".
 */
const LONGEST_TIME = "0".repeat(15);

/**
 * Every text the chip can say, the time at its longest: for a status
 * column's least width (`chipLeastWidth`), so the loaded table and its
 * skeleton give way at the same width, and "Last opened …" puts the chip
 * under the name on a phone (#1180).
 */
export function screenStatusLabels(t: WebTranslator<"screens">): string[] {
  return [
    t("status.online"),
    t("status.offline"),
    t("status.revoked"),
    t("status.neverOpened"),
    t("status.lastOpened", { time: LONGEST_TIME }),
  ];
}
