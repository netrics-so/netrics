"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { cn } from "@netrics/ui/lib/cn";

import { ApiError, setActiveProject } from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { useT } from "@/lib/i18n/client";

/** How a project switch ended. */
export type ProjectSwitchOutcome = "switched" | "archived" | "failed";

/**
 * Stores the active project and refreshes the page, whose lists follow it.
 * A refused switch refreshes too, so the switcher and the lists show what
 * is stored (a project archived meanwhile drops out of the switcher).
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

/**
 * The active project (#573), in the menu under the workspace: lists and
 * pickers on every page follow it; the choice is stored with the
 * membership, so it follows the user. Interim: Task 9's workspace
 * switcher lists the projects in its popover and replaces this.
 */
export function ProjectSwitcher({
  workspaceId,
  projects,
  activeProjectId,
}: {
  workspaceId: string;
  projects: readonly { id: string; name: string }[];
  activeProjectId: string | null;
}) {
  const t = useT("shell");
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(activeProjectId ?? "");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<Exclude<
    ProjectSwitchOutcome,
    "switched"
  > | null>(null);
  // The stored choice, after a refresh or a change elsewhere.
  useEffect(() => {
    setValue(activeProjectId ?? "");
  }, [activeProjectId]);

  async function onChange(next: string) {
    if (pending) return;
    const previous = value;
    setValue(next);
    setPending(true);
    setFailed(null);
    const outcome = await switchProject(workspaceId, next || null, () =>
      router.refresh(),
    );
    if (outcome !== "switched") {
      setValue(previous);
      setFailed(outcome);
    }
    setPending(false);
  }

  return (
    <div
      data-testid="project-switcher"
      className="flex flex-col gap-1.5 px-2 pt-2 pb-1"
    >
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={id}
          className="text-xs font-semibold whitespace-nowrap text-ink-muted"
        >
          {t("projectSwitcher")}
        </label>
        <Link
          href={workspacePath(workspaceId, "settings/projects")}
          className="min-w-0 truncate rounded-small text-xs font-medium text-ink-muted outline-none hover:text-ink focus-visible:focus-ring"
        >
          {t("manageProjects")}
        </Link>
      </div>
      <select
        id={id}
        value={value}
        aria-busy={pending}
        onChange={(event) => void onChange(event.target.value)}
        className={cn(
          "h-10 w-full min-w-0 cursor-pointer appearance-auto rounded-control bg-surface px-3 text-sm text-ink ring-1 ring-line ring-inset",
          "transition-shadow duration-fast ease-standard hover:ring-line-strong",
          "outline-none focus-visible:field-focus",
        )}
      >
        <option value="">{t("allProjects")}</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
      {failed ? (
        <p role="alert" className="m-0 text-xs text-bad">
          {t(failed === "archived" ? "projectArchived" : "projectSwitchFailed")}
        </p>
      ) : null}
    </div>
  );
}
