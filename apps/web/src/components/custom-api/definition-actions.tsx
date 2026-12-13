"use client";

import type { IconName } from "@netrics/ui/components/icon";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { PageAction } from "@netrics/ui/components/page-header";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, type ReactNode } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { apiErrorMessage } from "@/lib/api";
import { announceLeave, dirtyChecks } from "@/lib/leave-check";
import {
  archiveDefinition,
  deleteDefinitionDraft,
  exportDefinition,
  unarchiveDefinition,
} from "@/lib/custom-api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

/*
 * A custom API's actions (plan Task 20), the same in the list's row menu
 * and on its page's header: Open (the row only), Connect, Export,
 * Restore a version, Archive, in that order and with the same words.
 * An archived definition has Restore from archive (#1189, #1197) where
 * Archive sits.
 * An action the member cannot use stays in its place, disabled, with
 * the reason (their role, an archived definition, a single version).
 * Archive asks first (useConfirmation), then the page's leave checks, if
 * any is dirty (the leave question, once); Restore asks nothing (it is
 * not destructive and an archived definition has nothing to edit);
 * Export downloads the file; each tells its result through useNotify.
 *
 * A draft (#1188) has two actions only: Continue (the builder where it
 * was left) and Delete draft, which asks first; nothing else applies to
 * a definition without a version.
 */

export type DefinitionAccess = {
  /** connections:create: connect, build, import. */
  canCreate: boolean;
  /** connections:update: archive and restore; with canCreate, new versions. */
  canUpdate: boolean;
};

/** What the actions read of a definition. */
export type DefinitionRef = {
  id: string;
  name: string;
  currentVersion: number;
  archivedAt: string | null;
  /** Absent: a definition with versions. */
  status?: "draft" | "ready";
};

export type DefinitionActionId =
  | "open"
  | "connect"
  | "export"
  | "restoreVersion"
  | "archive"
  | "restore"
  | "continueDraft"
  | "deleteDraft";

export type DefinitionAction = {
  id: DefinitionActionId;
  label: string;
  icon?: IconName;
  /** A link action's target (absent while it is disabled). */
  href?: string;
  onClick?: () => void;
  /** Set: disabled, for this reason. */
  disabledReason?: string;
};

export type DefinitionClient = {
  archiveDefinition: typeof archiveDefinition;
  unarchiveDefinition: typeof unarchiveDefinition;
  exportDefinition: typeof exportDefinition;
  deleteDefinitionDraft: typeof deleteDefinitionDraft;
};

const DEFAULT_CLIENT: DefinitionClient = {
  archiveDefinition,
  unarchiveDefinition,
  exportDefinition,
  deleteDefinitionDraft,
};

export const definitionPath = (workspaceId: string, id: string) =>
  `/workspaces/${workspaceId}/custom-apis/${id}`;

/** Where a draft (#1188) is continued: the new custom API's builder. */
export const draftPath = (workspaceId: string, id: string) =>
  `/workspaces/${workspaceId}/custom-apis/new?resume=${id}`;

/** The page a definition's row opens: its own, or a draft's builder. */
export const rowPath = (workspaceId: string, definition: DefinitionRef) =>
  definition.status === "draft"
    ? draftPath(workspaceId, definition.id)
    : definitionPath(workspaceId, definition.id);

/** Why each action cannot be used now, or null where it can. */
export function useDefinitionReasons(access: DefinitionAccess) {
  const t = useT("customApi.reasons");
  return useCallback(
    (definition: DefinitionRef) => {
      const archived = definition.archivedAt !== null;
      return {
        connect: !access.canCreate
          ? t("cannotCreate")
          : archived
            ? t("archivedConnect")
            : null,
        restoreVersion: !(access.canCreate && access.canUpdate)
          ? t("cannotUpdate")
          : archived
            ? t("archivedVersion")
            : definition.currentVersion <= 1
              ? t("oneVersion")
              : null,
        archive: !access.canUpdate ? t("cannotUpdate") : null,
        // Restore from archive, for an archived one: its own words (#1197).
        restore: !access.canUpdate ? t("cannotRestore") : null,
      };
    },
    [access.canCreate, access.canUpdate, t],
  );
}

/**
 * The actions of a definition, and the confirmation they ask in
 * (render `dialog` once). `onArchived` runs after an archive (the page
 * refreshes by default).
 */
export function useDefinitionActions(
  workspaceId: string,
  access: DefinitionAccess,
  client: DefinitionClient = DEFAULT_CLIENT,
): {
  actionsFor: (
    definition: DefinitionRef,
    options?: { withOpen?: boolean },
  ) => DefinitionAction[];
  dialog: ReactNode;
} {
  const t = useT("customApi.menu");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const notify = useNotify();
  const { ask, dialog } = useConfirmation();
  const reasonsOf = useDefinitionReasons(access);
  const reasonText = useT("customApi.reasons");
  // One request at a time per action: a double click sends once.
  const busy = useRef(new Set<string>());

  const once = useCallback(async (key: string, run: () => Promise<void>) => {
    if (busy.current.has(key)) return;
    busy.current.add(key);
    try {
      await run();
    } finally {
      busy.current.delete(key);
    }
  }, []);

  const actionsFor = useCallback(
    (
      definition: DefinitionRef,
      { withOpen = false }: { withOpen?: boolean } = {},
    ): DefinitionAction[] => {
      if (definition.status === "draft")
        return [
          {
            id: "continueDraft",
            label: t("continueDraft"),
            icon: "arrow-up-right",
            ...(access.canCreate
              ? { href: draftPath(workspaceId, definition.id) }
              : { disabledReason: reasonText("cannotCreate") }),
          },
          {
            id: "deleteDraft",
            label: t("deleteDraft"),
            ...(access.canCreate
              ? {
                  onClick: () =>
                    void once(`delete:${definition.id}`, async () => {
                      const confirmed = await ask({
                        title: t("deleteDraftTitle", {
                          name: definition.name,
                        }),
                        text: t("deleteDraftText"),
                        confirm: t("deleteDraft"),
                        cancel: common("cancel"),
                        destructive: true,
                      });
                      if (!confirmed) return;
                      try {
                        await client.deleteDefinitionDraft(
                          workspaceId,
                          definition.id,
                        );
                      } catch (cause) {
                        notify({
                          kind: "error",
                          title: apiErrorMessage(cause, locale),
                        });
                        return;
                      }
                      notify({
                        kind: "success",
                        title: t("draftDeleted", { name: definition.name }),
                      });
                      router.refresh();
                    }),
                }
              : { disabledReason: reasonText("cannotCreate") }),
          },
        ];
      const base = definitionPath(workspaceId, definition.id);
      const reasons = reasonsOf(definition);
      const actions: DefinitionAction[] = [];
      if (withOpen)
        actions.push({
          id: "open",
          label: t("open"),
          icon: "arrow-up-right",
          href: base,
        });
      actions.push(
        {
          id: "connect",
          label: t("connect"),
          icon: "plug",
          ...(reasons.connect
            ? { disabledReason: reasons.connect }
            : { href: `${base}/connect` }),
        },
        {
          id: "export",
          label: t("export"),
          onClick: () =>
            void once(`export:${definition.id}`, async () => {
              try {
                await client.exportDefinition(workspaceId, definition.id);
              } catch (cause) {
                notify({
                  kind: "error",
                  title: t("exportFailed", {
                    reason: apiErrorMessage(cause, locale),
                  }),
                });
              }
            }),
        },
        {
          id: "restoreVersion",
          label: t("restoreVersion"),
          icon: "refresh",
          ...(reasons.restoreVersion
            ? { disabledReason: reasons.restoreVersion }
            : { href: `${base}?tab=history` }),
        },
        definition.archivedAt !== null
          ? {
              id: "restore",
              label: t("restore"),
              ...(reasons.restore
                ? { disabledReason: reasons.restore }
                : {
                    onClick: () =>
                      void once(`restore:${definition.id}`, async () => {
                        try {
                          await client.unarchiveDefinition(
                            workspaceId,
                            definition.id,
                          );
                        } catch (cause) {
                          notify({
                            kind: "error",
                            title: apiErrorMessage(cause, locale),
                          });
                          return;
                        }
                        notify({
                          kind: "success",
                          title: t("restored", { name: definition.name }),
                        });
                        router.refresh();
                      }),
                  }),
            }
          : {
              id: "archive",
              label: t("archive"),
              ...(reasons.archive
                ? { disabledReason: reasons.archive }
                : {
                    onClick: () =>
                      void once(`archive:${definition.id}`, async () => {
                        const confirmed = await ask({
                          title: t("archiveTitle", { name: definition.name }),
                          text: t("archiveText"),
                          confirm: t("archive"),
                          cancel: common("cancel"),
                          destructive: true,
                        });
                        if (!confirmed) return;
                        // The page then shows the archived custom API, and a
                        // refresh is not a navigation: unsaved work of the page
                        // would go without a word. So Archive asks the page's
                        // leave checks (lib/leave-check) once, as any exit
                        // does: on the Builder tab, the builder's unsaved
                        // edits (its leave guard, Task 21). "Leave" is announced only once
                        // the archive went through: a refused one leaves every
                        // guard armed.
                        const dirty = dirtyChecks();
                        if (dirty[0] && !(await dirty[0].ask())) return;
                        try {
                          await client.archiveDefinition(
                            workspaceId,
                            definition.id,
                          );
                        } catch (cause) {
                          notify({
                            kind: "error",
                            title: apiErrorMessage(cause, locale),
                          });
                          return;
                        }
                        // Outside the request's try: a guard's own failure is
                        // not "the archive failed".
                        await announceLeave(dirty);
                        notify({
                          kind: "success",
                          title: t("archived", { name: definition.name }),
                        });
                        router.refresh();
                      }),
                  }),
            },
      );
      return actions;
    },
    [
      workspaceId,
      access.canCreate,
      reasonsOf,
      reasonText,
      t,
      common,
      once,
      client,
      notify,
      locale,
      ask,
      router,
    ],
  );

  return { actionsFor, dialog };
}

/** The actions as a row menu's items. */
export function DefinitionMenuItems({
  actions,
}: {
  actions: DefinitionAction[];
}) {
  return (
    <>
      {actions.map((action) => (
        <DropdownMenuItem
          key={action.id}
          icon={action.icon}
          disabled={action.disabledReason !== undefined}
          disabledReason={action.disabledReason}
          {...(action.href ? { render: <Link href={action.href} /> } : {})}
          {...(action.onClick ? { onClick: action.onClick } : {})}
        >
          {action.label}
        </DropdownMenuItem>
      ))}
    </>
  );
}

/** The actions as a page header's PageActions (its menu). */
export function DefinitionPageActions({
  actions,
}: {
  actions: DefinitionAction[];
}) {
  return (
    <>
      {actions.map((action) => (
        <PageAction
          key={action.id}
          icon={action.icon}
          disabled={action.disabledReason !== undefined}
          disabledReason={action.disabledReason}
          {...(action.href ? { render: <Link href={action.href} /> } : {})}
          {...(action.onClick ? { onClick: action.onClick } : {})}
        >
          {action.label}
        </PageAction>
      ))}
    </>
  );
}
