"use client";

import { useCallback, useEffect, useRef } from "react";

import { useT } from "@/lib/i18n/client";
import type { Notice } from "@/lib/notify/notice-queue";
import { useNotify, type NoticeHandle } from "@/lib/notify/notify-provider";
import type { StudioAction, StudioState } from "@/lib/studio-document";

import { useStudioModelContext } from "../context/studio-model";

/** One removal's notice and the step its Undo may take back. */
type Removal = {
  /** The notice as shown, to take its action away. */
  notice: Notice;
  handle: NoticeHandle | null;
  /**
   * The revision the deletion made, and the history it left: null until
   * the deletion's render is seen.
   */
  step: { revision: number; past: StudioState["past"] } | null;
  /** The revision before the deletion (the one the call saw). */
  before: number;
  done: boolean;
};

/**
 * The notice of a removal ("Widget deleted.", "Slide deleted.", Back to
 * auto, a filter) with Undo (spec "Consistency rules", call 7), on the
 * draft's revision counter, never on the history's length (capped at
 * 100). Call it right after the deletion's dispatch. The deletion's
 * revision is recorded once its render is seen; Undo dispatches `undo`
 * only while the draft is still at that revision (a save of it counts:
 * it keeps the history, so Undo goes back from the saved version and the
 * draft is unsaved again) and the Studio is mounted. Otherwise, after
 * another edit, an undo, a discard or leaving the Studio, the notice
 * loses its action (it reads the same, without Undo) and a late press
 * does nothing. One press only.
 */
export function useRemovalNoticeFor(
  state: Pick<StudioState, "revision" | "past">,
  dispatch: (action: StudioAction) => void,
  notify: (notice: Notice) => NoticeHandle,
): (input: { text: string }) => void {
  const t = useT("studio.session");
  const removals = useRef(new Set<Removal>());
  const seen = useRef(state);
  const mounted = useRef(true);

  const expire = useCallback((removal: Removal) => {
    if (removal.done) return;
    removal.done = true;
    removals.current.delete(removal);
    const { action: _action, ...quiet } = removal.notice;
    removal.handle?.update(quiet);
  }, []);

  useEffect(() => {
    seen.current = state;
    for (const removal of [...removals.current]) {
      if (removal.step === null) {
        // The deletion's own render: one revision on from the call's.
        if (state.revision === removal.before + 1)
          removal.step = { revision: state.revision, past: state.past };
        else if (state.revision !== removal.before) expire(removal);
        continue;
      }
      if (state.revision === removal.step.revision) continue;
      // A save's answer keeps the history: the step is still the last.
      if (state.past === removal.step.past)
        removal.step = { ...removal.step, revision: state.revision };
      else expire(removal);
    }
  }, [state, expire]);

  useEffect(() => {
    mounted.current = true;
    const open = removals.current;
    return () => {
      mounted.current = false;
      for (const removal of [...open]) expire(removal);
    };
  }, [expire]);

  return useCallback(
    ({ text }: { text: string }) => {
      const removal: Removal = {
        notice: { kind: "success", title: text },
        handle: null,
        step: null,
        before: seen.current.revision,
        done: false,
      };
      removal.notice = {
        ...removal.notice,
        action: {
          label: t("undo"),
          onAction: () => {
            const current = seen.current;
            const valid =
              !removal.done &&
              mounted.current &&
              removal.step !== null &&
              current.revision === removal.step.revision;
            removal.done = true;
            removals.current.delete(removal);
            if (valid) dispatch({ type: "undo" });
          },
        },
      };
      removals.current.add(removal);
      removal.handle = notify(removal.notice);
    },
    [dispatch, notify, t],
  );
}

/** `useRemovalNoticeFor` on the Studio's draft and the app's notices. */
export function useRemovalNotice(): (input: { text: string }) => void {
  const { state, dispatch } = useStudioModelContext();
  return useRemovalNoticeFor(state, dispatch, useNotify());
}
