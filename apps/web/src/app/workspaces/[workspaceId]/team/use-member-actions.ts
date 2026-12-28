"use client";

import type { Member, WorkspaceRole } from "@netrics/contracts";
import type { DataTableHandle } from "@netrics/ui/components/data-table";
import { useRef, useState, type RefObject } from "react";

import { useConfirmation, type Question } from "@/components/confirm-dialog";
import { useRowFocusAfterRemoval } from "@/components/page/use-focus-after-removal";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import {
  ApiError,
  apiErrorMessage,
  removeMember,
  updateMemberRole,
} from "@/lib/api";
import { homeHref } from "@/lib/entry-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { roleChangeKind } from "@/lib/team";
import { refusedAction } from "@/lib/refused-action";

/*
 * What the Team page does to a membership (spec "Team", "Actions and
 * their questions"): change a role, remove a member, leave. Each asks
 * first (useConfirmation, the title naming the person and the change),
 * then sends one request; a second press while one runs does nothing.
 * The server decides: its refusals are told, never assumed away.
 *
 * - 409 last_owner: the caller shows it (the flyout's Banner).
 * - 403 (the actor's role changed) and 404 (the member is gone): a
 *   notice, and the list is read again.
 * - Leaving: a full load of `/` straight after the answer, nothing of the
 *   workspace is read again (no refresh), as after deleting one.
 */

export type RoleChangeOutcome =
  | { kind: "changed" }
  | { kind: "cancelled" }
  /** 403 or 404: told by a notice, the list read again. */
  | { kind: "stale" }
  /** Told by the caller: 409 last_owner, or any other failure. */
  | { kind: "failed"; message: string };

/** The members table's test id. */
export const MEMBERS_TABLE = "members-table";

export function useMemberActions({
  workspaceId,
  workspaceName,
  selfId,
  members,
  onGone,
  table,
}: {
  workspaceId: string;
  workspaceName: string;
  /** The signed-in person's user id. */
  selfId: string;
  members: readonly Member[];
  /** A member removed here or found gone: their flyout may still close. */
  onGone: (userId: string) => void;
  /** The members table's handle: the focus after a removal. */
  table: RefObject<DataTableHandle | null>;
}) {
  const t = useT("workspace.team");
  const common = useT("common");
  const roles = useT("common.roles");
  const sentences = useT("common.roleSentences");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const confirm = useConfirmation();
  const busy = useRef(false);
  // The member whose request runs (its flyout's button is busy).
  const [pending, setPending] = useState<string | null>(null);
  // After a removal: the next row's link, else the one before, else the
  // table's first link.
  const { neighbourOf, moveFocusAfter } = useRowFocusAfterRemoval({
    table,
    items: members,
    idOf: (member) => member.userId,
    fallback: () => {
      const first = table.current?.rowKeys()[0];
      return first === undefined
        ? null
        : (table.current?.rowControl(first) ?? null);
    },
  });

  const roleName = (role: WorkspaceRole) => t(`roleNames.${role}`);

  function roleQuestion(member: Member, to: WorkspaceRole): Question {
    const name = member.displayName;
    const now = t("questions.now", { role: roleName(member.role) });
    switch (roleChangeKind(member.role, to)) {
      case "grant-owner":
        return {
          title: t("questions.ownerTitle", { name }),
          text: `${sentences("owner")} ${t("questions.ownerUndo")}`,
          confirm: t("questions.ownerConfirm"),
          cancel: common("cancel"),
          // Opens on Cancel: it cannot be taken back by the one granting.
          destructive: true,
        };
      case "raise":
        return {
          title: t("questions.raiseTitle", { name, role: to }),
          text: `${sentences(to)} ${now}`,
          confirm: t("questions.raiseConfirm", { role: to }),
          cancel: common("cancel"),
        };
      case "lower":
        return {
          title: t("questions.lowerTitle", { name, role: roles(to) }),
          text: `${sentences(to)} ${now} ${t("questions.lowerLoses")}`,
          confirm: t("questions.lowerConfirm", { role: roles(to) }),
          cancel: common("cancel"),
        };
    }
  }

  /** A refusal: 403 and 404 told here (refusedAction, the list read again). */
  function refused(cause: unknown, member: Member): RoleChangeOutcome {
    if (
      cause instanceof ApiError &&
      cause.status === 409 &&
      cause.code === "last_owner"
    )
      return { kind: "failed", message: t("failed.lastOwner") };
    let gone = false;
    const message = refusedAction(cause, (kind) => {
      gone = kind === "gone";
      return gone
        ? t("failed.gone", { name: member.displayName })
        : t("failed.forbidden");
    });
    if (message === null)
      return { kind: "failed", message: apiErrorMessage(cause, locale) };
    if (gone) onGone(member.userId);
    notify({ kind: "error", title: message });
    refreshRoute();
    return { kind: "stale" };
  }

  /** Asks, then changes `member`'s role to `to`. */
  async function changeRole(
    member: Member,
    to: WorkspaceRole,
  ): Promise<RoleChangeOutcome> {
    if (busy.current || to === member.role) return { kind: "cancelled" };
    busy.current = true;
    try {
      if (!(await confirm.ask(roleQuestion(member, to))))
        return { kind: "cancelled" };
      setPending(member.userId);
      await updateMemberRole(workspaceId, member.userId, to);
      notify({
        kind: "success",
        title: t("done.roleChanged", {
          name: member.displayName,
          role: to,
        }),
      });
      refreshRoute();
      return { kind: "changed" };
    } catch (cause) {
      return refused(cause, member);
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  /** Asks, then leaves the workspace: a full load of `/` after it. */
  async function leave(): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    try {
      const sure = await confirm.ask({
        title: t("questions.leaveTitle", { workspace: workspaceName }),
        text: t("questions.leaveText"),
        confirm: t("questions.leaveConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) return false;
      setPending(selfId);
      await removeMember(workspaceId, selfId);
      // At once: no refresh, no read of the workspace in between.
      window.location.assign(homeHref());
      return true;
    } catch (cause) {
      // Removed elsewhere meanwhile: what Leave wanted is done.
      if (cause instanceof ApiError && cause.status === 404) {
        window.location.assign(homeHref());
        return true;
      }
      const self = members.find((member) => member.userId === selfId);
      const outcome = self
        ? refused(cause, self)
        : ({
            kind: "failed",
            message: apiErrorMessage(cause, locale),
          } as const);
      if (outcome.kind === "failed")
        notify({ kind: "error", title: outcome.message });
      return false;
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  /**
   * Asks, then removes `member`. True when a flyout open on the member is
   * done: removed, or found changed (403, 404: told by a notice, the list
   * read again). Removing oneself is leaving (its question and the full
   * load); the page offers Leave for that, never Remove.
   */
  async function remove(member: Member): Promise<boolean> {
    if (member.userId === selfId) return leave();
    if (busy.current) return false;
    busy.current = true;
    let next: string | null = null;
    try {
      const sure = await confirm.ask({
        title: t("questions.removeTitle", {
          name: member.displayName,
          workspace: workspaceName,
        }),
        text: t("questions.removeText", { email: member.email }),
        confirm: t("questions.removeConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) return false;
      setPending(member.userId);
      next = neighbourOf(member.userId);
      await removeMember(workspaceId, member.userId);
      // Once the row is gone and the layers gave the focus back: the next
      // row, or the one before it.
      moveFocusAfter(member.userId, next);
      onGone(member.userId);
      notify({
        kind: "success",
        title: t("done.removed", { name: member.displayName }),
      });
      refreshRoute();
      return true;
    } catch (cause) {
      const outcome = refused(cause, member);
      if (outcome.kind === "failed") {
        notify({ kind: "error", title: outcome.message });
        return false;
      }
      // 403 or 404: told, the list read again; a flyout open on the
      // member has nothing left to do. Should the row leave with it, the
      // focus moves on as after a removal here (dropped if it stays).
      moveFocusAfter(member.userId, next);
      return true;
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  return { changeRole, remove, leave, pending, dialog: confirm.dialog };
}
