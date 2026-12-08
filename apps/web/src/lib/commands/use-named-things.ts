"use client";

import { useEffect, useRef, useState } from "react";

import {
  loadNamedThings,
  NO_NAMED_THINGS,
  type NamedLoad,
  type NamedThings,
} from "./named";

export interface NamedState {
  things: NamedThings;
  /** Nothing has arrived yet: the first reading is still running. */
  loading: boolean;
  /** The last reading could not read some lists. */
  failed: boolean;
}

type Loader = (
  workspaceId: string,
  permissions: { viewDevices: boolean },
) => Promise<NamedLoad>;

/**
 * The palette's named things (dashboards, sources, screens, goals,
 * people), read again on every opening: what was created, renamed or
 * deleted since shows without a full reload. While a reading runs, the
 * previous lists stay on screen (no flicker; the selection keeps its row),
 * and a list that fails keeps what it showed before; the next opening
 * tries it again. Only the newest reading counts, however they finish.
 */
export function useNamedThings(
  open: boolean,
  workspaceId: string,
  viewDevices: boolean,
  load: Loader = loadNamedThings,
): NamedState {
  const [state, setState] = useState<NamedState>({
    things: NO_NAMED_THINGS,
    loading: false,
    failed: false,
  });
  const latest = useRef(0);
  // The workspace (and permission) the lists on screen belong to: another
  // one starts from nothing, never with the previous workspace's lists.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!open) return;
    latest.current += 1;
    const reading = latest.current;
    const key = `${workspaceId}:${viewDevices}`;
    if (loadedFor.current !== key) {
      loadedFor.current = null;
      setState({ things: NO_NAMED_THINGS, loading: true, failed: false });
    }
    void load(workspaceId, { viewDevices }).then(
      ({ things, failed, failedLists }) => {
        if (reading !== latest.current) return;
        loadedFor.current = key;
        setState((now) => {
          const kept = { ...things };
          for (const list of failedLists)
            (kept as Record<string, unknown>)[list] = now.things[list];
          return { things: kept, loading: false, failed };
        });
      },
    );
  }, [open, workspaceId, viewDevices, load]);
  return state;
}
