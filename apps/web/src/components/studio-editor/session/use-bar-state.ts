"use client";

import type { StatusTone } from "@netrics/ui/components/status-chip";

import { workspacePath } from "@/lib/app-nav";
import { useT } from "@/lib/i18n/client";

import { useStudio } from "../context/studio-context";
import type { UnsavedChip } from "./use-unsaved-work";

/** What the state chip says and how (spec "The top bar", item 4). */
export const CHIP: Record<UnsavedChip, { tone: StatusTone; busy: boolean }> = {
  saved: { tone: "neutral", busy: false },
  unsaved: { tone: "warning", busy: false },
  saving: { tone: "neutral", busy: true },
  checking: { tone: "neutral", busy: true },
  offline: { tone: "error", busy: false },
};

/**
 * What the bar and review mode's bar both say: the state chip's
 * words, why Save, Discard changes or Play cannot act, Show on screens'
 * name with its count, and where Back leads.
 */
export function useBarState(chip: UnsavedChip) {
  const t = useT("studio.bar");
  const editor = useT("studio.editor");
  const common = useT("common");
  const { workspaceId, session, dirty, liveScreens, slide } = useStudio();
  const saving = session.saving;
  const chipText = {
    saved: t("saved"),
    unsaved: t("unsaved"),
    saving: common("saving"),
    checking: t("checking"),
    offline: t("offline"),
  }[chip];
  // Save's reasons (call 8): one at a time, the most pressing first.
  const saveReason = saving
    ? common("saving")
    : session.waiting
      ? t("waiting")
      : chip === "offline"
        ? t("offlineReason")
        : !dirty
          ? t("noChanges")
          : null;
  const assigned = liveScreens?.length ?? 0;
  const showOnScreens =
    assigned > 0
      ? editor("showOnTvsCount", { count: assigned })
      : editor("showOnTvs");
  const discardReason = saving
    ? common("saving")
    : session.waiting
      ? t("waiting")
      : t("nothingToDiscard");
  return {
    chipText,
    saveReason,
    showOnScreens,
    playable: slide !== null && slide !== undefined,
    canDiscard: dirty && !saving && !session.waiting,
    discardReason,
    back: workspacePath(workspaceId, "dashboards"),
  };
}
