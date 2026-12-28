"use client";

import type { Invitation } from "@netrics/contracts";
import { can, canManageMember, type WorkspaceRole } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableActionColumn,
  type DataTableColumn,
  type DataTableHandle,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Section } from "@netrics/ui/components/section";
import { Spinner } from "@netrics/ui/components/spinner";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { useMemo, useRef, type RefObject } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { HashRedirect } from "@/components/page/hash-redirect";
import {
  RELATIVE_TIME_LEAST_WIDTH,
  RelativeTime,
} from "@/components/page/relative-time";
import { ShallowLink } from "@/components/page/shallow-link";
import { useRowFocusAfterRemoval } from "@/components/page/use-focus-after-removal";
import {
  useCloseWhenGone,
  useFlyoutParam,
} from "@/components/page/use-flyout-param";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { teamHref } from "@/lib/admin-links";
import { ApiError, apiErrorMessage, revokeInvitation } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { refusedAction } from "@/lib/refused-action";

import { InviteFlyout } from "./invite-flyout";

/*
 * The Team page's invitations (spec "Team"): the section "Invitations"
 * (only for a role that may invite: `members:add`), the invite flyout
 * (`?invite=1`) and the old `#invite-email` anchor, which lands there.
 *
 * The table lists the open invitations: Email (no link: an invitation has
 * no page), Role, Invited by, Expires (relative, the time as tooltip),
 * and a neutral chip "Link, shown once" on one made without mail. Its one
 * visible action, Revoke, is offered where the reader may give the
 * invitation's role (canManageMember "add"; the server decides again),
 * asks first, and afterwards puts the focus on the next row's Revoke.
 * Empty: one line; in a workspace of one member an EmptyState with
 * "Invite member".
 *
 * `?invite=1` opens nothing for a role that may not invite: the parameter
 * is dropped and a notice says why.
 */

/** The invitations table's test id. */
export const INVITATIONS_TABLE = "invitations-table";

type InvitationRow = { invitation: Invitation };

function useColumns(): DataTableColumn<InvitationRow>[] {
  const t = useT("workspace.team");
  const i = useT("workspace.team.invitations");
  const locale = useLocale();
  const roleWidth = useMemo(
    () =>
      chipLeastWidth(
        (["owner", "admin", "editor", "viewer"] as const).map((role) =>
          t(`roleNames.${role}`),
        ),
      ),
    [t],
  );
  return useMemo(
    () => [
      {
        id: "email",
        label: i("columns.email"),
        role: "primary",
        cell: ({ invitation }) => (
          <DataTableName
            title={invitation.email}
            {...(invitation.delivery === "manual"
              ? {
                  badges: <StatusChip tone="neutral">{i("manual")}</StatusChip>,
                }
              : {})}
          />
        ),
        sortValue: ({ invitation }) => invitation.email,
      },
      {
        id: "role",
        label: i("columns.role"),
        minWidth: roleWidth,
        cell: ({ invitation }) => t(`roleNames.${invitation.role}`),
      },
      {
        id: "invitedBy",
        label: i("columns.invitedBy"),
        priority: "low",
        omittable: true,
        cell: ({ invitation }) =>
          invitation.invitedByName ?? i("unknownInviter"),
      },
      {
        id: "expires",
        label: i("columns.expires"),
        minWidth: RELATIVE_TIME_LEAST_WIDTH,
        cell: ({ invitation }) => (
          <RelativeTime value={invitation.expiresAt} locale={locale} />
        ),
        sortValue: ({ invitation }) => invitation.expiresAt,
      },
    ],
    [t, i, locale, roleWidth],
  );
}

/** Asks, then revokes; the focus to the next row's Revoke afterwards. */
function useRevoke({
  workspaceId,
  invitations,
  table,
  fallback,
}: {
  workspaceId: string;
  invitations: readonly Invitation[];
  table: RefObject<DataTableHandle | null>;
  fallback: () => HTMLElement | null;
}) {
  const t = useT("workspace.team");
  const i = useT("workspace.team.invitations");
  const common = useT("common");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const confirm = useConfirmation();
  const busy = useRef(false);
  const { neighbourOf, moveFocusAfter } = useRowFocusAfterRemoval({
    table,
    items: invitations,
    idOf: (invitation) => invitation.id,
    part: "action",
    fallback,
  });

  async function revoke(invitation: Invitation) {
    if (busy.current) return;
    busy.current = true;
    let next: string | null = null;
    try {
      const sure = await confirm.ask({
        title: i("questions.revokeTitle", { email: invitation.email }),
        text: i("questions.revokeText"),
        confirm: i("questions.revokeConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) return;
      next = neighbourOf(invitation.id);
      await revokeInvitation(workspaceId, invitation.id);
      moveFocusAfter(invitation.id, next);
      notify({ kind: "success", title: i("done.revoked") });
      refreshRoute();
    } catch (cause) {
      // 404: accepted, revoked or expired meanwhile; 403: a role changed.
      const refused = refusedAction(cause, (kind) =>
        kind === "gone"
          ? i("failed.gone", { email: invitation.email })
          : t("failed.forbidden"),
      );
      if (refused) {
        notify({ kind: "error", title: refused });
      } else {
        notify({ kind: "error", title: apiErrorMessage(cause, locale) });
        if (cause instanceof ApiError) return;
      }
      // Changed elsewhere, or no answer: the list is read again. Should
      // the row leave with it, the focus moves on as after a revoke here
      // (dropped by itself if the row stays).
      moveFocusAfter(invitation.id, next);
      refreshRoute();
    } finally {
      busy.current = false;
    }
  }

  return { revoke, dialog: confirm.dialog };
}

export function TeamInvitations({
  workspaceId,
  workspaceName,
  role,
  invitations,
  members,
}: {
  workspaceId: string;
  workspaceName: string;
  /** The reader's role. */
  role: WorkspaceRole;
  /** The open invitations; null for a role that may not see them. */
  invitations: readonly Invitation[] | null;
  /** How many members the workspace has. */
  members: number;
}) {
  const t = useT("workspace.team");
  const i = useT("workspace.team.invitations");
  const locale = useLocale();
  const mayInvite = can(role, "members:add");
  const flyout = useFlyoutParam("invite", {
    valid: (value) => value === "1" && mayInvite,
    ...(mayInvite ? {} : { invalidNotice: t("inviteReason") }),
  });
  const closeOnce = useCloseWhenGone(flyout, flyout.value);
  const inviteHref = teamHref(workspaceId, { invite: true });

  const list = useMemo(() => invitations ?? [], [invitations]);
  const table = useRef<DataTableHandle>(null);
  // Where the focus goes when the last invitation was revoked.
  const emptyLine = useRef<HTMLParagraphElement>(null);
  const emptyAction = useRef<HTMLAnchorElement>(null);
  const actions = useRevoke({
    workspaceId,
    invitations: list,
    table,
    fallback: () => emptyLine.current ?? emptyAction.current,
  });
  const rows = useMemo(
    () => list.map((invitation) => ({ invitation })),
    [list],
  );
  const columns = useColumns();
  const allColumns: (
    DataTableColumn<InvitationRow> | DataTableActionColumn<InvitationRow>
  )[] = [
    ...columns,
    {
      kind: "action",
      id: "revoke",
      label: i("columns.action"),
      rowAction: ({ invitation }) =>
        canManageMember(role, invitation.role, "add")
          ? {
              label: i("revoke"),
              // Short: the primary cell holds the chip too.
              "aria-label": i("revokeLabel", { email: invitation.email }),
              onClick: () => void actions.revoke(invitation),
            }
          : null,
    },
  ];

  return (
    <>
      {/* The palette's and older links' anchor: the flyout's URL. */}
      <HashRedirect map={{ "#invite-email": inviteHref }} />
      {invitations !== null ? (
        <Section title={i("title")}>
          {members <= 1 && list.length === 0 ? (
            <EmptyState
              icon="team"
              title={i("emptyTitle")}
              description={i("emptyDescription")}
              action={
                <Button icon="plus" asChild>
                  <ShallowLink ref={emptyAction} href={inviteHref}>
                    {t("invite")}
                  </ShallowLink>
                </Button>
              }
            />
          ) : (
            <DataTable<InvitationRow>
              label={i("tableLabel")}
              data-testid={INVITATIONS_TABLE}
              ref={table}
              sortByLabels={{
                label: t("sortBy.label"),
                ascending: t("sortBy.ascending"),
                descending: t("sortBy.descending"),
              }}
              columns={allColumns}
              rows={rows}
              rowKey={({ invitation }) => invitation.id}
              locale={locale}
              empty={
                <p
                  ref={emptyLine}
                  tabIndex={-1}
                  className="m-0 text-ink-muted outline-none"
                >
                  {i("none")}
                </p>
              }
            />
          )}
        </Section>
      ) : null}
      <InviteFlyout
        workspaceId={workspaceId}
        workspaceName={workspaceName}
        actorRole={role}
        openInvitations={list}
        open={flyout.value !== null}
        onOpenChange={(next) => {
          if (!next) closeOnce();
        }}
      />
      {actions.dialog}
    </>
  );
}

/** The invitations section while the page loads: its title and skeleton. */
export function TeamInvitationsSkeleton() {
  const i = useT("workspace.team.invitations");
  const columns = useColumns();
  return (
    <Section title={i("title")}>
      <DataTable<InvitationRow>
        label={i("tableLabel")}
        columns={columns}
        rows={[]}
        rowKey={({ invitation }) => invitation.id}
        loading
        loadingRows={2}
        empty={<Spinner label={i("loading")} />}
      />
    </Section>
  );
}
