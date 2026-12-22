"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { ApiError, setActiveProject } from "@/lib/api";

/** How a project switch ended. */
export type ProjectSwitchOutcome = "switched" | "archived" | "failed";

/**
 * Stores the active project (#573) and refreshes the page, whose lists
 * follow it. A refused switch refreshes too, so the switcher and the lists
 * show what is stored (a project archived meanwhile drops out).
 */
export async function switchProject(
  workspaceId: string,
  projectId: string | null,
  refresh: () => void,
): Promise<ProjectSwitchOutcome> {
  let outcome: ProjectSwitchOutcome = "switched";
  try {
    await setActiveProject(workspaceId, projectId);
  } catch (cause) {
    outcome =
      cause instanceof ApiError && cause.code === "project_archived"
        ? "archived"
        : "failed";
  }
  refresh();
  return outcome;
}

export interface ProjectSwitch {
  /** The active project as shown: the stored one, or the one just chosen. */
  activeId: string | null;
  /** The project being switched to ("" is All projects), while it runs. */
  pending: string | null;
  /** Why the last switch was refused, until it has been seen. */
  failed: Exclude<ProjectSwitchOutcome, "switched"> | null;
  /**
   * Switches; resolves how it ended ("busy": another switch is still
   * running, nothing was done).
   */
  choose(projectId: string | null): Promise<ProjectSwitchOutcome | "busy">;
  /**
   * The popover closed: a refusal shown in it has been seen and goes. A
   * switch still running keeps its answer: a refusal that arrives after
   * the close is shown the next time the popover opens, then goes too.
   */
  dismiss(): void;
}

/**
 * The active project of the workspace switcher. The choice is stored
 * first: the switcher marks the new project once the API accepted it
 * (the row shows a spinner meanwhile), and keeps the stored one when the
 * switch is refused. One switch at a time: AppShell holds the one
 * instance and hands it to the switchers (rail and drawer) and the
 * palette, and a lock refuses a second call even in the same tick.
 */
/**
 * AppShell's instance, for a page that switches too (Projects' "Show only
 * this project"): one lock for the shell's switchers, the palette and the
 * page, and the switcher shows the page's switch as pending.
 */
export const ShellProjectSwitch = createContext<ProjectSwitch | null>(null);

/** AppShell's project switch; null outside the shell. */
export function useShellProjectSwitch(): ProjectSwitch | null {
  return useContext(ShellProjectSwitch);
}

export function useProjectSwitch(
  workspaceId: string,
  storedId: string | null,
): ProjectSwitch {
  const refreshRoute = useRouteRefresh();
  const [activeId, setActiveId] = useState(storedId);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<ProjectSwitch["failed"]>(null);
  // Set before the first await: two calls in one tick see it.
  const running = useRef(false);
  // The stored choice, after a refresh or a change elsewhere.
  useEffect(() => {
    setActiveId(storedId);
  }, [storedId]);
  // Another workspace: nothing of the last one's switch is left.
  useEffect(() => {
    setFailed(null);
  }, [workspaceId]);

  return {
    activeId,
    pending,
    failed,
    async choose(projectId) {
      if (running.current) return "busy";
      running.current = true;
      setPending(projectId ?? "");
      setFailed(null);
      let outcome: ProjectSwitchOutcome;
      try {
        outcome = await switchProject(workspaceId, projectId, () =>
          refreshRoute(),
        );
      } finally {
        running.current = false;
        setPending(null);
      }
      if (outcome === "switched") {
        setActiveId(projectId);
        return outcome;
      }
      setFailed(outcome);
      return outcome;
    },
    dismiss() {
      if (pending === null) setFailed(null);
    },
  };
}
