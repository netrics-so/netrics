"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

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
 * switch is refused. One switch at a time.
 */
export function useProjectSwitch(
  workspaceId: string,
  storedId: string | null,
): ProjectSwitch {
  const router = useRouter();
  const [activeId, setActiveId] = useState(storedId);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<ProjectSwitch["failed"]>(null);
  // The stored choice, after a refresh or a change elsewhere.
  useEffect(() => {
    setActiveId(storedId);
  }, [storedId]);

  return {
    activeId,
    pending,
    failed,
    async choose(projectId) {
      if (pending !== null) return "busy";
      setPending(projectId ?? "");
      setFailed(null);
      const outcome = await switchProject(workspaceId, projectId, () =>
        router.refresh(),
      );
      setPending(null);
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
