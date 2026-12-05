"use client";
import { createContext, useCallback, useContext } from "react";

/**
 * Editor work whose answer is still to come and that then changes the
 * draft (#1022): the server's check of a rows widget's columns, source or
 * version, the question before personal fields are shown, a new widget or
 * a type change waiting for that check, an image upload or an app icon.
 * Saving, saving a copy, discarding and loading the saved version wait
 * until none is left: an answer that lands during a save would be lost to
 * the saved copy, or land on widgets the save gave new ids.
 */
export interface PendingEdits {
  /** `work`, counted until it settles. */
  track<T>(work: Promise<T>): Promise<T>;
  /** How many are still running. */
  readonly count: number;
}

export function pendingEdits(): PendingEdits {
  let count = 0;
  return {
    track<T>(work: Promise<T>): Promise<T> {
      count += 1;
      return work.then(
        (value) => {
          count -= 1;
          return value;
        },
        (cause: unknown) => {
          count -= 1;
          throw cause;
        },
      );
    },
    get count() {
      return count;
    },
  };
}

/** The Studio's pending edits; none outside the Studio (tests, viewers). */
export const PendingEditsContext = createContext<PendingEdits | null>(null);

/**
 * Counts `work` among the Studio's pending edits; outside the Studio it
 * runs as it is.
 */
export function useTrackEdit() {
  const pending = useContext(PendingEditsContext);
  return useCallback(
    <T>(work: Promise<T>): Promise<T> => (pending ? pending.track(work) : work),
    [pending],
  );
}
