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
  }, [workspaceId, preparationId]);
  const current = state.id === preparationId ? state : EMPTY;
  const missingPin =
    pinned !== undefined &&
    current.versions !== null &&
    current.next !== null &&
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
        if (alive)
          setState((previous) =>
            previous.id === preparationId && previous.versions
              ? {
                  ...previous,
                  versions: mergeVersions(
                    previous.versions,
                    history.versions.filter(
                      (entry) => entry.version === pinned,
                    ),
                  ),
                }
              : previous,
          );
      })
      .catch(() => {});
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
  return {
    versions: current.versions,
    failed: current.failed,
    hasMore: next !== null,
    loadMore,
  };
}
