"use client";

import { useSyncExternalStore, type ReactNode } from "react";

import { useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { isDirty } from "@/lib/studio-document";

import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import {
  isFormulaDraft,
  liveUnfinished,
  type UnfinishedText,
} from "./unfinished-texts";
import { useOnline } from "./use-online";

/** Why the Studio holds work that leaving would lose (spec "Leave guard"). */
export type UnsavedReason =
  "draft" | "formula" | "unfinished" | "pending" | "saving";

/** What the bar's state chip says. */
export type UnsavedChip =
  "saved" | "unsaved" | "saving" | "checking" | "offline";

export type UnsavedWorkInput = {
  /** The draft differs from the saved version (`isDirty`). */
  draftDirty: boolean;
  /** The unfinished texts that still count (`liveUnfinished`). */
  unfinished: readonly UnfinishedText[];
  /** A check or upload whose answer changes the draft is running. */
  pending: boolean;
  /** A save or a copy is in flight. */
  saving: boolean;
  online: boolean;
};

/** The reasons and the chip, pure. */
export function unsavedWork({
  draftDirty,
  unfinished,
  pending,
  saving,
  online,
}: UnsavedWorkInput): { reasons: UnsavedReason[]; chip: UnsavedChip } {
  const reasons: UnsavedReason[] = [];
  if (draftDirty) reasons.push("draft");
  if (unfinished.some(isFormulaDraft)) reasons.push("formula");
  if (unfinished.some((item) => !isFormulaDraft(item)))
    reasons.push("unfinished");
  if (pending) reasons.push("pending");
  if (saving) reasons.push("saving");
  const unsaved = reasons.some((reason) => reason !== "pending");
  const chip: UnsavedChip = saving
    ? "saving"
    : !online
      ? "offline"
      : pending && !unsaved
        ? "checking"
        : reasons.length > 0
          ? "unsaved"
          : "saved";
  return { reasons, chip };
}

/**
 * Unsaved work and the leave guard it registers (with the browser's Back,
 * call 23): while saving, the save finishes on its own; while only a
 * check runs, its result is lost; otherwise the guard's own question.
 * Returns the guard's dialog for the page to render.
 */
export function useUnsavedWorkFor(input: UnsavedWorkInput): {
  dirty: boolean;
  reasons: UnsavedReason[];
  chip: UnsavedChip;
  dialog: ReactNode;
} {
  const t = useT("studio.session");
  const { reasons, chip } = unsavedWork(input);
  const dirty = reasons.length > 0;
  const message = input.saving
    ? t("leaveSaving")
    : reasons.length === 1 && reasons[0] === "pending"
      ? t("leaveChecking")
      : undefined;
  const dialog = useLeaveGuard(dirty, message, { history: true });
  return { dirty, reasons, chip, dialog };
}

const noItems: readonly UnfinishedText[] = [];

/** `useUnsavedWorkFor` on the Studio's draft, registry and session. */
export function useUnsavedWork() {
  const { unfinished } = useStudio();
  const { state, session } = useStudioModelContext();
  const items = useSyncExternalStore(
    unfinished.subscribe,
    () => unfinished.items,
    () => noItems,
  );
  const online = useOnline();
  return useUnsavedWorkFor({
    draftDirty: isDirty(state),
    unfinished: liveUnfinished(items, state.draft.slides),
    pending: session.waiting,
    saving: session.saving,
    online,
  });
}
