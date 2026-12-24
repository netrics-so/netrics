"use client";

import { useCallback, useEffect, useRef } from "react";

import { useT } from "@/lib/i18n/client";
import type { Notice } from "@/lib/notify/notice-queue";
import { useNotify, type NoticeHandle } from "@/lib/notify/notify-provider";
import type { StudioAction, StudioState } from "@/lib/studio-document";

import { useStudioModelContext } from "../context/studio-model";

/** What the notice reads of the Studio's state. */
type Seen = Pick<StudioState, "revision" | "version" | "frozen">;

/** One removal, from the call to its notice's end. */
type Removal = {
  text: string;
  /** The revision and version the call saw (before the deletion). */
  before: Seen;
  /** The revision the deletion made: null until its render is seen. */
  revision: number | null;
  handle: NoticeHandle | null;
  notice: Notice | null;
  done: boolean;
};

/**
 * The notice of a removal ("Widget deleted.", "Slide deleted.", Back to
 * auto, a filter) with Undo (spec "Consistency rules", call 7, Review
 * Focus 2). Call it in the same event handler, right after the deletion's
 * dispatch. The contract, for every caller (Tasks 10, 12, 13, 18):
 *
 * - A removal that changed nothing (the reducer refused it: the last
 *   slide, any edit while a save runs) raises no notice at all.
 * - The notice is bound to the revision its removal produced (the
 *   reducer's counter, never the history's length, which is capped at
 *   100). Its Undo dispatches `undo` only while that is still the latest
 *   revision, the Studio is mounted and no save runs; one press only.
 * - After another edit, an undo, a redo or Discard the notice stays but
 *   its Undo is gone (it reads the same, without the action). After a
 *   save or the saved version loaded (Undo does not reach across them)
 *   the notice is dismissed. Leaving the Studio takes its Undo away.
 * - Two removals in a row: only the last one's Undo is live.
 *
 * The deletion's render is seen in an effect; a removal whose render has
 * not come by the next task (a dispatch that changed nothing) is dropped.
 */
export function useRemovalNoticeFor(
  state: Seen,
  dispatch: (action: StudioAction) => void,
  notify: (notice: Notice) => NoticeHandle,
): (input: { text: string }) => void {
  const t = useT("studio.session");
  const removals = useRef(new Set<Removal>());
  const seen = useRef<Seen>(state);
  const mounted = useRef(true);

  /** Ends a removal: dropped (no notice yet), quieted or dismissed. */
  const end = useCallback((removal: Removal, how: "quiet" | "dismiss") => {
    if (removal.done) return;
    removal.done = true;
    removals.current.delete(removal);
    if (!removal.handle) return;
    if (how === "dismiss") removal.handle.dismiss();
    else removal.handle.update({ kind: "success", title: removal.text });
  }, []);

  const show = useCallback(
    (removal: Removal) => {
      const notice: Notice = {
        kind: "success",
        title: removal.text,
        action: {
          label: t("undo"),
          onAction: () => {
            const now = seen.current;
            const valid =
              !removal.done &&
              mounted.current &&
              !now.frozen &&
              now.revision === removal.revision;
            removal.done = true;
            removals.current.delete(removal);
            if (valid) dispatch({ type: "undo" });
          },
        },
      };
      removal.notice = notice;
      removal.handle = notify(notice);
    },
    [dispatch, notify, t],
  );

  const { revision, version, frozen } = state;
  useEffect(() => {
    seen.current = { revision, version, frozen };
    for (const removal of [...removals.current]) {
      if (removal.revision === null) {
        // The deletion's own render: exactly one revision on, same version.
        if (
          revision === removal.before.revision + 1 &&
          version === removal.before.version
        ) {
          removal.revision = revision;
          show(removal);
        } else if (revision !== removal.before.revision) end(removal, "quiet");
        continue;
      }
      if (revision === removal.revision) continue;
      // A save or the saved version loaded: the history is gone.
      end(removal, version !== removal.before.version ? "dismiss" : "quiet");
    }
  }, [revision, version, frozen, show, end]);

  useEffect(() => {
    mounted.current = true;
    const open = removals.current;
    return () => {
      mounted.current = false;
      for (const removal of [...open]) end(removal, "quiet");
    };
  }, [end]);

  return useCallback(
    ({ text }: { text: string }) => {
      const removal: Removal = {
        text,
        before: seen.current,
        revision: null,
        handle: null,
        notice: null,
        done: false,
      };
      removals.current.add(removal);
      // A dispatch that changed nothing renders nothing: no notice.
      setTimeout(() => {
        if (removal.revision === null) end(removal, "quiet");
      }, 0);
    },
    [end],
  );
}

/** `useRemovalNoticeFor` on the Studio's draft and the app's notices. */
export function useRemovalNotice(): (input: { text: string }) => void {
  const { state, dispatch } = useStudioModelContext();
  return useRemovalNoticeFor(state, dispatch, useNotify());
}
