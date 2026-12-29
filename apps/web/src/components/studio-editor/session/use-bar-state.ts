"use client";

import type { StatusTone } from "@netrics/ui/components/status-chip";

import { workspacePath } from "@/lib/app-nav";
import { useT } from "@/lib/i18n/client";

import { useStudio } from "../context/studio-context";
import { useOnline } from "./use-online";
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
 * Why a save cannot start now (call 8), one reason at a time, the most
 * pressing first; null when it can. Save's own reasons, and those of
 * every other control that saves: Make primary (which saves a clean
 * draft too, `clean`) and the banner's "Try again". Each of them is
 * disabled with this reason instead of doing nothing.
 */
export function useSaveReason({
  clean = false,
  offline,
}: {
  clean?: boolean;
  /** Offline as the state chip says it (the browser's word by default). */
  offline?: boolean;
} = {}) {
  const t = useT("studio.bar");
  const common = useT("common");
  const { session, dirty } = useStudio();
  const online = useOnline();
  return session.saving
    ? common("saving")
    : session.waiting
      ? t("waiting")
      : (offline ?? !online)
        ? t("offlineReason")
        : !dirty && !clean
          ? t("noChanges")
          : null;
}

/**
 * What the bar and review mode's bar both say: the state chip's
 * words, why Save, Undo, Redo, Discard changes or Play cannot act, Show
 * on screens' name with its count, and where Back leads.
 */
export function useBarState(chip: UnsavedChip) {
  const t = useT("studio.bar");
  const editor = useT("studio.editor");
  const common = useT("common");
  const { workspaceId, session, dirty, liveScreens, slide, state } =
    useStudio();
  const saving = session.saving;
  const saveReason = useSaveReason({ offline: chip === "offline" });
  const chipText = {
    saved: t("saved"),
    unsaved: t("unsaved"),
    saving: common("saving"),
    checking: t("checking"),
    offline: t("offline"),
  }[chip];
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
  // Undo, Redo and Play: disabled with why, never without a word.
  const undoReason = saving
    ? common("saving")
    : state.past.length === 0
      ? t("nothingToUndo")
      : null;
  const redoReason = saving
    ? common("saving")
    : state.future.length === 0
      ? t("nothingToRedo")
      : null;
  const playable = slide !== null && slide !== undefined;
  return {
    chipText,
    saveReason,
    undoReason,
    redoReason,
    playReason: playable ? null : t("noSlideToPlay"),
    showOnScreens,
    playable,
    canDiscard: dirty && !saving && !session.waiting,
    discardReason,
    back: workspacePath(workspaceId, "dashboards"),
  };
}
