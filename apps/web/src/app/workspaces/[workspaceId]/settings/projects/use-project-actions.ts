"use client";

import type { Project } from "@netrics/contracts";
import type { DataTableHandle } from "@netrics/ui/components/data-table";
import { useMemo, useRef, type ReactNode, type RefObject } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { useRowFocusAfterRemoval } from "@/components/page/use-focus-after-removal";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import {
  useProjectSwitch,
  useShellProjectSwitch,
} from "@/components/shell/use-project-switch";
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

/** The projects table's test id. */
export const PROJECTS_TABLE = "projects-table";

export type ProjectActions = {
  /** `shownNow`: the member shows only this project (the question says what happens to that). */
  archive(
    project: Project,
    contents: ProjectContents,
    shownNow: boolean,
  ): Promise<void>;
  unarchive(project: Project): Promise<void>;
  showOnly(project: Project): Promise<void>;
  /** The active project as the switch knows it (null: All projects). */
  activeId: string | null;
  /** The question's dialog: render it beside the table. */
  dialog: ReactNode;
};

export function useProjectActions({
  workspaceId,
  projects,
  activeProjectId,
  tileIds,
  table,
}: {
  workspaceId: string;
  projects: readonly Project[];
  activeProjectId: string | null;
  /** The projects table's handle: the focus after a row left its tile. */
  table: RefObject<DataTableHandle | null>;
  /** The filter tiles' element ids (the focus's last places). */
  tileIds: { active: string; archived: string };
}): ProjectActions {
  const t = useT("projectsPage");
  const common = useT("common");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const confirm = useConfirmation();
  // The shell's one switch (its lock and pending row); a page outside the
  // shell (tests) has its own.
  const own = useProjectSwitch(workspaceId, activeProjectId);
  const projectSwitch = useShellProjectSwitch() ?? own;
  const busy = useRef(false);

  // Stable while the list is: a re-render between an answer and the
  // refresh must not cancel the focus move after Archive or Unarchive
  // (useRowFocusAfterRemoval drops it when the array still holds the row).
  const active = useMemo(
    () => projects.filter((project) => project.archivedAt === null),
    [projects],
  );
  const archived = useMemo(
    () => projects.filter((project) => project.archivedAt !== null),
    [projects],
  );
  const afterArchive = useRowFocusAfterRemoval({
    table,
    items: active,
    idOf: (project) => project.id,
    fallback: () => document.getElementById(tileIds.archived),
  });
  const afterUnarchive = useRowFocusAfterRemoval({
    table,
    items: archived,
    idOf: (project) => project.id,
    part: "action",
    fallback: () => document.getElementById(tileIds.active),
  });

  /** A refusal, told; the list read again when the world changed. */
  function refused(cause: unknown, project: Project) {
    if (cause instanceof ApiError && cause.status === 404) {
      notify({
        kind: "error",
        title: t("failed.gone", { name: project.name }),
      });
      refreshRoute();
      return;
    }
    if (cause instanceof ApiError && cause.status === 403) {
      notify({ kind: "error", title: t("failed.forbidden") });
      refreshRoute();
      return;
    }
    notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    // No answer (the connection dropped): the change may have landed, so
    // the list is read again rather than left as it may no longer be.
    if (!(cause instanceof ApiError)) refreshRoute();
  }

  /** Unarchives at once; `moveFocus` when it was the row's own button. */
  async function sendUnarchive(project: Project, moveFocus: boolean) {
    if (busy.current) return;
    busy.current = true;
    try {
      const next = moveFocus ? afterUnarchive.neighbourOf(project.id) : null;
      await unarchiveProject(workspaceId, project.id);
      if (moveFocus) afterUnarchive.moveFocusAfter(project.id, next);
      notify({
        kind: "success",
        title: t("done.unarchived", { name: project.name }),
      });
      refreshRoute();
    } catch (cause) {
      refused(cause, project);
    } finally {
      busy.current = false;
    }
  }

  async function archive(
    project: Project,
    contents: ProjectContents,
    shownNow: boolean,
  ) {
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
        // The server clears the choice of everyone looking through it,
        // and unarchiving does not restore it (setProjectArchived, #641).
        text: shownNow ? `${text} ${t("questions.archiveShownNow")}` : text,
        confirm: t("questions.archiveConfirm"),
        cancel: common("cancel"),
        // It can be undone: the question opens on its answer, not Cancel.
      });
      if (!sure) return;
      const next = afterArchive.neighbourOf(project.id);
      await archiveProject(workspaceId, project.id);
      afterArchive.moveFocusAfter(project.id, next);
      notify({
        kind: "success",
        title: t("done.archived", { name: project.name }),
        action: {
          label: t("undo"),
          onAction: () => void sendUnarchive(project, false),
        },
      });
      refreshRoute();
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
