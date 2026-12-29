"use client";
import { createContext, useCallback, useContext } from "react";

/**
 * Editor work whose answer is still to come and that then changes the
 * draft (#1022): the server's check of a rows widget's columns, source or
 * version, the question before personal fields are shown, a new widget or
 * a type change waiting for that check, an image upload or an app icon,
 * a goal made from a goal widget. Saving, saving a copy, discarding and
 * loading the saved version wait until none is left: an answer that lands
 * during a save would be lost to the saved copy, or land on widgets the
 * save gave new ids.
 */
export interface PendingEdits {
  /**
   * `work`, counted until it settles, or for as long as `isCurrent` says
   * its answer will still be used: a check made moot by a newer choice or
   * another slide no longer holds a save up, though its request is still
   * on the way (it drops its answer itself, by the same test).
   */
  track<T>(work: Promise<T>, isCurrent?: () => boolean): Promise<T>;
  /** How many still running will change the draft when they answer. */
  readonly count: number;
  /**
   * Called when work starts and when it settles (#1035: the state chip
   * says "Checking…" from the start); returns the unsubscribe.
   */
  subscribe(listener: () => void): () => void;
}

export function pendingEdits(): PendingEdits {
  const running = new Set<{ isCurrent: () => boolean }>();
  const listeners = new Set<() => void>();
  const always = () => true;
  return {
    track<T>(work: Promise<T>, isCurrent: () => boolean = always): Promise<T> {
      const entry = { isCurrent };
      const notify = () => {
        for (const listener of [...listeners]) listener();
      };
      running.add(entry);
      notify();
      const settle = () => {
        running.delete(entry);
        notify();
      };
      return work.then(
        (value) => {
          settle();
          return value;
        },
        (cause: unknown) => {
          settle();
          throw cause;
        },
      );
    },
    get count() {
      let count = 0;
      for (const entry of running) if (entry.isCurrent()) count += 1;
      return count;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * What an editor field edits now (a widget's or a slide's id), for answers
 * that come later (#1022): `isCurrent(target)` holds while the field still
 * shows that target in the same showing; `show(null)` when the field is
 * gone (the widget deleted, the inspector closed). Every change of target
 * advances a generation, and `isCurrent` keeps the one it was asked in:
 * a target shown again after another (slide A, then B, then A) is a new
 * showing, so an answer started in the first is not applied (#1035).
 * Showing the same target again (every render) changes nothing.
 */
export function liveTargets() {
  let shown: string | null = null;
  let generation = 0;
  return {
    show(target: string | null) {
      if (target === shown) return;
      shown = target;
      generation += 1;
    },
    isCurrent: (target: string) => {
      const at = generation;
      return () => shown === target && generation === at;
    },
  };
}

/**
 * `work`'s answer, applied only while `isCurrent` still holds, and a
 * pending edit only while so too (#1022). With `liveTargets`' `isCurrent`
 * that is the target and its generation (#1035). The answer is applied
 * before the edit stops counting: whatever waits for the count (Save
 * enabled again, a save held up) finds it in the draft, never the draft
 * without it.
 */
export function applyWhileCurrent<T>(
  track: <V>(work: Promise<V>, isCurrent?: () => boolean) => Promise<V>,
  work: Promise<T>,
  isCurrent: () => boolean,
  apply: (value: T) => void,
): Promise<T> {
  return track(
    work.then((value) => {
      if (isCurrent()) apply(value);
      return value;
    }),
    isCurrent,
  );
}

/** The Studio's pending edits; none outside the Studio (tests, viewers). */
export const PendingEditsContext = createContext<PendingEdits | null>(null);

/**
 * Counts `work` among the Studio's pending edits (while `isCurrent`);
 * outside the Studio it runs as it is.
 */
export function useTrackEdit() {
  const pending = useContext(PendingEditsContext);
  return useCallback(
    <T>(work: Promise<T>, isCurrent?: () => boolean): Promise<T> =>
      pending ? pending.track(work, isCurrent) : work,
    [pending],
  );
}
