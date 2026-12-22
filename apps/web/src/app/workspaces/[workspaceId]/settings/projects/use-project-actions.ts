"use client";

import type { Project } from "@netrics/contracts";
import { useRouter } from "next/navigation";
import { useRef } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { useFocusAfterRemoval } from "@/components/page/use-focus-after-removal";
import { useProjectSwitch } from "@/components/shell/use-project-switch";
import {
  ApiError,
  apiErrorMessage,
  archiveProject,
  unarchiveProject,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import type { ProjectContents } from "@/lib/projects";

/*
 * What the Projects page does to a project from its rows (spec
 * "Projects", "Actions"): archive (asks first, not destructive: it can be
 * undone), unarchive (at once), show only this project (the switcher's
 * action, useProjectSwitch). One request at a time: a second press while
 * one runs does nothing (a lock, not a disabled button, so the focus stays
 * on the control that was pressed). The server decides; its refusals are
 * told, never assumed away:
 *
 * - 404 (the project is gone) and 403 (the role changed meanwhile): a
 *   notice, and the list is read again.
 * - Anything else (429, a network failure, 5xx): the API's message as an
 *   error notice; nothing changed, nothing is read again.
 *
 * Archiving clears every member's active project that pointed at it on
 * the server (setProjectArchived, #641): the list read again says "All
 * projects", so nothing is switched first.
 *
 * Focus once a row has left the tile it was in (the page's job): after
 * Archive the next active row's link, else the one before, else the
 * Archived tile; after Unarchive the next archived row's Unarchive, else
 * the one before, else the Active tile (the Archived tile goes with the
 * last archived project).
 */

/** The table's test id: the focus after a change looks for its controls. */
export const PROJECTS_TABLE = "projects-table";

/** The id of a row's Unarchive button. */
export const unarchiveId = (projectId: string) => `unarchive-${projectId}`;

/** The ids of the controls of the shown rows, in order. */
function shownIds(kind: "link" | "unarchive"): string[] {
  const table = document.querySelector(`[data-testid="${PROJECTS_TABLE}"]`);
  if (!table) return [];
  if (kind === "unarchive")
    return [...table.querySelectorAll<HTMLElement>('[id^="unarchive-"]')].map(
      (button) => button.id.slice("unarchive-".length),
    );
  const ids: string[] = [];
  for (const link of table.querySelectorAll<HTMLAnchorElement>(
    'a[href]:not([aria-hidden="true"])',
  )) {
    const id = new URL(link.href, window.location.href).searchParams.get(
      "project",
    );
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** The row after `id`, or the one before it when it is the last. */
function neighbourOf(id: string, kind: "link" | "unarchive"): string | null {
  const ids = shownIds(kind);
  const at = ids.indexOf(id);
  return at === -1 ? null : (ids[at + 1] ?? ids[at - 1] ?? null);
}

function rowLink(id: string): HTMLElement | null {
  const table = document.querySelector(`[data-testid="${PROJECTS_TABLE}"]`);
  return (
    [
      ...(table?.querySelectorAll<HTMLAnchorElement>(
        'a[href]:not([aria-hidden="true"])',
      ) ?? []),
    ].find(
      (anchor) =>
        new URL(anchor.href, window.location.href).searchParams.get(
          "project",
        ) === id,
    ) ?? null
  );
}

export type ProjectActions = {
  archive(project: Project, contents: ProjectContents): Promise<void>;
  unarchive(project: Project): Promise<void>;
  showOnly(project: Project): Promise<void>;
  /** The active project as the switch knows it (null: All projects). */
  activeId: string | null;
  /** The question's dialog: render it beside the table. */
  dialog: React.ReactNode;
};

export function useProjectActions({
  workspaceId,
  projects,
  activeProjectId,
  tileIds,
}: {
  workspaceId: string;
  projects: readonly Project[];
  activeProjectId: string | null;
  /** The filter tiles' element ids (the focus's last places). */
  tileIds: { active: string; archived: string };
}): ProjectActions {
  const t = useT("projectsPage");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const notify = useNotify();
  const confirm = useConfirmation();
  const projectSwitch = useProjectSwitch(workspaceId, activeProjectId);
  const busy = useRef(false);

  const active = projects.filter((project) => project.archivedAt === null);
  const archived = projects.filter((project) => project.archivedAt !== null);
  const afterArchive = useFocusAfterRemoval(
    active,
    (project) => project.id,
    (next) =>
      (next ? rowLink(next) : null) ??
      document.getElementById(tileIds.archived),
  );
  const afterUnarchive = useFocusAfterRemoval(
    archived,
    (project) => project.id,
    (next) =>
      (next ? document.getElementById(unarchiveId(next)) : null) ??
      document.getElementById(tileIds.active),
  );

  /** A refusal, told; the list read again when the world changed. */
  function refused(cause: unknown, project: Project) {
    if (cause instanceof ApiError && cause.status === 404) {
      notify({
        kind: "error",
        title: t("failed.gone", { name: project.name }),
      });
      router.refresh();
      return;
    }
    if (cause instanceof ApiError && cause.status === 403) {
      notify({ kind: "error", title: t("failed.forbidden") });
      router.refresh();
      return;
    }
    notify({ kind: "error", title: apiErrorMessage(cause, locale) });
  }

  /** Unarchives at once; `moveFocus` when it was the row's own button. */
  async function sendUnarchive(project: Project, moveFocus: boolean) {
    if (busy.current) return;
    busy.current = true;
    try {
      const next = moveFocus ? neighbourOf(project.id, "unarchive") : null;
      await unarchiveProject(workspaceId, project.id);
      if (moveFocus) afterUnarchive(project.id, next);
      notify({
        kind: "success",
        title: t("done.unarchived", { name: project.name }),
      });
      router.refresh();
    } catch (cause) {
      refused(cause, project);
    } finally {
      busy.current = false;
    }
  }

  async function archive(project: Project, contents: ProjectContents) {
    if (busy.current) return;
    busy.current = true;
    try {
      const text =
        contents === null
          ? t("questions.archiveTextUnknown")
          : contents.dashboards + contents.sources === 0
            ? t("questions.archiveTextEmpty")
            : t("questions.archiveText", contents);
      const sure = await confirm.ask({
        title: t("questions.archiveTitle", { name: project.name }),
        text,
        confirm: t("questions.archiveConfirm"),
        cancel: common("cancel"),
        // It can be undone: the question opens on its answer, not Cancel.
      });
      if (!sure) return;
      const next = neighbourOf(project.id, "link");
      await archiveProject(workspaceId, project.id);
      afterArchive(project.id, next);
      notify({
        kind: "success",
        title: t("done.archived", { name: project.name }),
        action: {
          label: t("undo"),
          onAction: () => void sendUnarchive(project, false),
        },
      });
      router.refresh();
    } catch (cause) {
      refused(cause, project);
    } finally {
      busy.current = false;
    }
  }

  async function showOnly(project: Project) {
    const outcome = await projectSwitch.choose(project.id);
    if (outcome === "switched")
      notify({
        kind: "success",
        title: t("done.shown", { name: project.name }),
      });
    else if (outcome === "archived")
      notify({
        kind: "error",
        title: t("failed.switchArchived", { name: project.name }),
      });
    else if (outcome === "failed")
      notify({
        kind: "error",
        title: t("failed.switch", { name: project.name }),
      });
  }

  return {
    archive,
    unarchive: (project) => sendUnarchive(project, true),
    showOnly,
    activeId: projectSwitch.activeId,
    dialog: confirm.dialog,
  };
}
