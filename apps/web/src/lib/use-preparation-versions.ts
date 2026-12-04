"use client";
import { useCallback, useEffect, useState } from "react";
import { readDefinitionHistory, type DefinitionHistory } from "./data-api";

export type PreparationVersion = DefinitionHistory["versions"][number];

/** Versions merged by number, newest first, each once. */
export function mergeVersions(
  current: readonly PreparationVersion[],
  added: readonly PreparationVersion[],
): PreparationVersion[] {
  const byNumber = new Map(current.map((entry) => [entry.version, entry]));
  for (const entry of added) byNumber.set(entry.version, entry);
  return [...byNumber.values()].sort((a, b) => b.version - a.version);
}

interface State {
  id: string | undefined;
  versions: PreparationVersion[] | null;
  next: number | null;
  failed: boolean;
  /** A pinned version read on its own and not found, or not readable. */
  pinFailed?: number;
}

/**
 * Where a widget's pinned version stands (#947 review): none pinned,
 * its fields still loading, ready, or not to be had (the history failed,
 * or the version is not among the published ones). A pin is never
 * resolved to the latest output's fields.
 */
export type PinStatus = "none" | "loading" | "ready" | "failed";
export function pinStatus(state: {
  pinned: number | undefined;
  versions: readonly PreparationVersion[] | null;
  next: number | null;
  failed: boolean;
  pinFailed?: number;
}): PinStatus {
  if (state.pinned === undefined) return "none";
  if (state.versions?.some((entry) => entry.version === state.pinned))
    return "ready";
  if (state.failed || state.pinFailed === state.pinned) return "failed";
  if (state.versions === null) return "loading";
  // Every page read and the version is not there: it was never published.
  return state.next === null ? "failed" : "loading";
}
const EMPTY: State = {
  id: undefined,
  versions: null,
  next: null,
  failed: false,
};

/**
 * A preparation's published versions for the widget version pin (#947),
 * newest first, a page at a time (`loadMore` follows `nextBeforeVersion`),
 * with each version's output fields. A pinned version older than the pages
 * loaded is read on its own, so its fields are known.
 */
export function usePreparationVersions(
  workspaceId: string,
  preparationId: string | undefined,
  pinned?: number,
) {
  const [state, setState] = useState<State>(EMPTY);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!preparationId) return;
    let alive = true;
    readDefinitionHistory(workspaceId, "preparations", preparationId)
      .then((history) => {
        if (alive)
          setState({
            id: preparationId,
            versions: history.versions,
            next: history.nextBeforeVersion,
            failed: false,
          });
      })
      .catch(() => {
        if (alive)
          setState({
            id: preparationId,
            versions: [],
            next: null,
            failed: true,
          });
      });
    return () => {
      alive = false;
    };
  }, [workspaceId, preparationId, revision]);
  const current = state.id === preparationId ? state : EMPTY;
  const missingPin =
    pinned !== undefined &&
    current.versions !== null &&
    current.next !== null &&
    current.pinFailed !== pinned &&
    !current.versions.some((entry) => entry.version === pinned);
  useEffect(() => {
    if (!missingPin || !preparationId || pinned === undefined) return;
    let alive = true;
    readDefinitionHistory(
      workspaceId,
      "preparations",
      preparationId,
      pinned + 1,
      1,
    )
      .then((history) => {
        const found = history.versions.filter(
          (entry) => entry.version === pinned,
        );
        if (alive)
          setState((previous) =>
            previous.id === preparationId && previous.versions
              ? found.length
                ? {
                    ...previous,
                    versions: mergeVersions(previous.versions, found),
                  }
                : { ...previous, pinFailed: pinned }
              : previous,
          );
      })
      .catch(() => {
        if (alive)
          setState((previous) =>
            previous.id === preparationId
              ? { ...previous, pinFailed: pinned }
              : previous,
          );
      });
    return () => {
      alive = false;
    };
  }, [missingPin, workspaceId, preparationId, pinned]);
  const next = current.next;
  const loadMore = useCallback(() => {
    if (!preparationId || next === null) return;
    readDefinitionHistory(workspaceId, "preparations", preparationId, next)
      .then((history) =>
        setState((previous) =>
          previous.id === preparationId && previous.versions
            ? {
                ...previous,
                versions: mergeVersions(previous.versions, history.versions),
                next: history.nextBeforeVersion,
              }
            : previous,
        ),
      )
      .catch(() => setState((previous) => ({ ...previous, failed: true })));
  }, [workspaceId, preparationId, next]);
  const retry = useCallback(() => {
    setState(EMPTY);
    setRevision((value) => value + 1);
  }, []);
  return {
    versions: current.versions,
    failed: current.failed,
    hasMore: next !== null,
    loadMore,
    retry,
    pin: pinStatus({ ...current, pinned }),
  };
}
