"use client";

import type { Member, WorkspaceRole } from "@netrics/contracts";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { useConfirmation, type Question } from "@/components/confirm-dialog";
import { useFocusAfterRemoval } from "@/components/page/use-focus-after-removal";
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

/** The table's test id: the focus after a removal looks for its links. */
export const MEMBERS_TABLE = "members-table";

/** The row links' member ids, in the order shown. */
function shownMemberIds(): string[] {
  const table = document.querySelector(`[data-testid="${MEMBERS_TABLE}"]`);
  const ids: string[] = [];
  for (const link of table?.querySelectorAll<HTMLAnchorElement>(
    'a[href]:not([aria-hidden="true"])',
  ) ?? []) {
    const id = new URL(link.href, window.location.href).searchParams.get(
      "member",
    );
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** The row after `id`, or the one before it when it is the last. */
function neighbourOf(id: string): string | null {
  const ids = shownMemberIds();
  const at = ids.indexOf(id);
  return at === -1 ? null : (ids[at + 1] ?? ids[at - 1] ?? null);
}

/** The row link of `next`, else the table's first one. */
function focusTarget(next: string | null): HTMLElement | null {
  const table = document.querySelector(`[data-testid="${MEMBERS_TABLE}"]`);
  const links = [
    ...(table?.querySelectorAll<HTMLAnchorElement>(
      'a[href]:not([aria-hidden="true"])',
    ) ?? []),
  ];
  return (
    links.find(
      (anchor) =>
        new URL(anchor.href, window.location.href).searchParams.get(
          "member",
        ) === next,
    ) ??
    links[0] ??
    null
  );
}

export function useMemberActions({
  workspaceId,
  workspaceName,
  selfId,
  members,
  onGone,
}: {
  workspaceId: string;
  workspaceName: string;
  /** The signed-in person's user id. */
  selfId: string;
  members: readonly Member[];
  /** A member removed here or found gone: their flyout may still close. */
  onGone: (userId: string) => void;
}) {
  const t = useT("workspace.team");
  const common = useT("common");
  const roles = useT("common.roles");
  const sentences = useT("common.roleSentences");
  const locale = useLocale();
  const router = useRouter();
  const notify = useNotify();
  const confirm = useConfirmation();
  const busy = useRef(false);
  // The member whose request runs (its flyout's button is busy).
  const [pending, setPending] = useState<string | null>(null);
  const moveFocusAfter = useFocusAfterRemoval(
    members,
    (member) => member.userId,
    focusTarget,
  );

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

  /** A refusal: 403 and 404 told here (and the list read again). */
  function refused(cause: unknown, member: Member): RoleChangeOutcome {
    if (cause instanceof ApiError) {
      if (cause.status === 409 && cause.code === "last_owner")
        return { kind: "failed", message: t("failed.lastOwner") };
      if (cause.status === 404) {
        onGone(member.userId);
        notify({
          kind: "error",
          title: t("failed.gone", { name: member.displayName }),
        });
        router.refresh();
        return { kind: "stale" };
      }
      if (cause.status === 403) {
        notify({ kind: "error", title: t("failed.forbidden") });
        router.refresh();
        return { kind: "stale" };
      }
    }
    return { kind: "failed", message: apiErrorMessage(cause, locale) };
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
      router.refresh();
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
      const next = neighbourOf(member.userId);
      await removeMember(workspaceId, member.userId);
      // Once the row is gone and the layers gave the focus back: the next
      // row, or the one before it.
      moveFocusAfter(member.userId, next);
      onGone(member.userId);
      notify({
        kind: "success",
        title: t("done.removed", { name: member.displayName }),
      });
      router.refresh();
      return true;
    } catch (cause) {
      const outcome = refused(cause, member);
      if (outcome.kind === "failed") {
        notify({ kind: "error", title: outcome.message });
        return false;
      }
      // 403 or 404: told, the list read again; a flyout open on the
      // member has nothing left to do.
      return true;
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  return { changeRole, remove, leave, pending, dialog: confirm.dialog };
}
