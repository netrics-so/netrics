"use client";

import type { Member } from "@netrics/contracts";
import { can, type WorkspaceRole } from "@netrics/domain";
import { Avatar } from "@netrics/ui/components/avatar";
import { Button } from "@netrics/ui/components/button";
import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Section } from "@netrics/ui/components/section";
import { Spinner } from "@netrics/ui/components/spinner";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Toolbar } from "@netrics/ui/components/toolbar";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
} from "react";

import {
  RELATIVE_TIME_LEAST_WIDTH,
  RelativeTime,
} from "@/components/page/relative-time";
import { ShallowLink } from "@/components/page/shallow-link";
import { useFlyoutParam } from "@/components/page/use-flyout-param";
import { useListQuery } from "@/components/page/use-list-query";
import { teamHref } from "@/lib/admin-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { isOnlyOwner, memberMenu, sortMembers } from "@/lib/team";

import { MemberFlyout } from "./member-flyout";
import { parseTeamQuery, searchRecord, teamQueryParams } from "./team-query";
import { MEMBERS_TABLE, useMemberActions } from "./use-member-actions";

/*
 * The Team page's members (spec "Team"): the header with "Invite
 * member", the section "Members" with its search (from 8 members on) and
 * table, the member flyout and the questions. The server page loads the
 * members and who is reading; the list is whole, so search and sort run
 * here.
 *
 * URL state: the search (`?q=`, useListQuery, in place), the flyout
 * (`?member=<userId>`, useFlyoutParam, a pushed entry). An id that is no
 * member opens nothing and is told once. Rows are sorted owners first,
 * then by name; the Member and Joined headers sort too.
 */

/** From this many members on, the toolbar with the search shows. */
export const SEARCH_FROM = 8;

/** A member as a row shows it. */
type MemberRow = { member: Member; name: string; role: WorkspaceRole };

function useColumns(selfId: string): DataTableColumn<MemberRow>[] {
  const t = useT("workspace.team");
  const locale = useLocale();
  // The longest role name on one line ("Bearbeiter", "Betrachter"),
  // estimated as for a chip.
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
        id: "member",
        label: t("columns.member"),
        role: "primary",
        cell: ({ member }) => (
          <span className="flex min-w-0 flex-1 items-center gap-3">
            {/* The name follows: the picture is not read a second time. */}
            <Avatar
              name={member.displayName}
              size="small"
              aria-hidden="true"
              className="max-phone:hidden"
            />
            <DataTableName
              title={member.displayName}
              {...(member.userId === selfId
                ? { badges: <StatusChip tone="neutral">{t("you")}</StatusChip> }
                : {})}
              description={member.email}
            />
          </span>
        ),
        sortValue: (row) => row.name,
      },
      {
        id: "role",
        label: t("columns.role"),
        // A stacked row says it after the email, on the row's line
        // ("Role: Editor"; spec "Phone": name and menu, then email and
        // role).
        minWidth: roleWidth,
        cell: ({ role }) => t(`roleNames.${role}`),
      },
      {
        id: "joined",
        label: t("columns.joined"),
        priority: "low",
        omittable: true,
        minWidth: RELATIVE_TIME_LEAST_WIDTH,
        cell: ({ member }) => (
          <RelativeTime value={member.createdAt} locale={locale} />
        ),
        sortValue: ({ member }) => member.createdAt,
      },
    ],
    [t, locale, selfId, roleWidth],
  );
}

/** "5 members, 2 invitations open. Your role: Admin." */
function useDescription(
  members: number,
  invitations: number | null,
  role: WorkspaceRole,
): string {
  const t = useT("workspace.team");
  const roleName = t(`roleNames.${role}`);
  return invitations === null
    ? t("descriptionNoInvitations", { members, role: roleName })
    : t("description", { members, invitations, role: roleName });
}

/** "Invite member": the invite flyout's link, or disabled with why. */
function InviteAction({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: WorkspaceRole;
}) {
  const t = useT("workspace.team");
  if (!can(role, "members:add"))
    return (
      <Button icon="plus" disabled disabledReason={t("inviteReason")}>
        {t("invite")}
      </Button>
    );
  return (
    <Button icon="plus" asChild>
      <ShallowLink href={teamHref(workspaceId, { invite: true })}>
        {t("invite")}
      </ShallowLink>
    </Button>
  );
}

export function TeamMembers({
  workspaceId,
  workspaceName,
  members,
  invitations,
  actor,
}: {
  workspaceId: string;
  workspaceName: string;
  members: readonly Member[];
  /** Open invitations, or null for a role that may not see them. */
  invitations: number | null;
  /** The signed-in person: their user id and role here. */
  actor: { userId: string; role: WorkspaceRole };
}) {
  const t = useT("workspace.team");
  const locale = useLocale();
  const { query, change, type } = useListQuery(
    (params) => ({ q: parseTeamQuery(searchRecord(params)).q }),
    teamQueryParams,
  );
  const ids = useMemo(
    () => new Set(members.map((member) => member.userId)),
    [members],
  );
  // Removed here while their flyout closes: still valid in the URL until
  // the flyout's own Back has taken the parameter away.
  const goneHere = useRef(new Set<string>());
  const flyout = useFlyoutParam("member", {
    valid: (value) => ids.has(value) || goneHere.current.has(value),
    invalidNotice: t("memberGone"),
  });
  const actions = useMemberActions({
    workspaceId,
    workspaceName,
    selfId: actor.userId,
    members,
    onGone: (userId) => goneHere.current.add(userId),
  });
  const open =
    flyout.value === null
      ? null
      : (members.find((member) => member.userId === flyout.value) ?? null);
  // A member gone from the list read again (removed here, or found gone
  // by a request) while their flyout was open: its parameter goes too.
  // Closed once per opening (Back is asynchronous: the flyout's own close
  // and this one must not step back twice).
  const { value: openId, close } = flyout;
  const closedFor = useRef<string | null>(null);
  if (openId === null) closedFor.current = null;
  const closeOnce = useCallback(() => {
    if (openId === null || closedFor.current === openId) return;
    closedFor.current = openId;
    close();
  }, [openId, close]);
  useEffect(() => {
    if (openId !== null && open === null) closeOnce();
  }, [openId, open, closeOnce]);

  const rows = useMemo(
    () =>
      sortMembers(
        members.map((member) => ({
          member,
          name: member.displayName,
          role: member.role,
        })),
        locale,
      ),
    [members, locale],
  );
  const search = useDeferredValue(query.q).trim().toLocaleLowerCase(locale);
  const shown = useMemo(
    () =>
      search === ""
        ? rows
        : rows.filter(
            ({ member }) =>
              member.displayName.toLocaleLowerCase(locale).includes(search) ||
              member.email.toLocaleLowerCase(locale).includes(search),
          ),
    [rows, search, locale],
  );
  const columns = useColumns(actor.userId);
  const number = new Intl.NumberFormat(locale);
  const searchable = members.length >= SEARCH_FROM;
  const menuOf = (member: Member) =>
    memberMenu({
      actor,
      target: member,
      onlyOwner: isOnlyOwner(members, member.userId),
    });

  return (
    <>
      <PageHeader
        title={t("title")}
        description={useDescription(members.length, invitations, actor.role)}
        primaryAction={
          <InviteAction workspaceId={workspaceId} role={actor.role} />
        }
      />
      <Section title={t("membersTitle")}>
        {searchable ? (
          <Toolbar
            label={t("toolbarLabel")}
            search={{
              value: query.q,
              onValueChange: (q) => type({ q }),
              label: t("searchLabel"),
              placeholder: t("searchPlaceholder"),
              clearLabel: t("clearSearch"),
            }}
            count={
              search !== ""
                ? t("countOf", {
                    shown: number.format(shown.length),
                    total: number.format(members.length),
                  })
                : t("count", { count: members.length })
            }
          />
        ) : null}
        <DataTable<MemberRow>
          label={t("tableLabel")}
          data-testid={MEMBERS_TABLE}
          sortByLabels={{
            label: t("sortBy.label"),
            ascending: t("sortBy.ascending"),
            descending: t("sortBy.descending"),
          }}
          columns={columns}
          rows={shown}
          rowKey={(row) => row.member.userId}
          locale={locale}
          rowLink={(row, content) => (
            <ShallowLink href={flyout.href(row.member.userId)}>
              {content}
            </ShallowLink>
          )}
          rowMenu={({ member }) => {
            const menu = menuOf(member);
            if (!menu.changeRole && !menu.remove && !menu.leave) return null;
            return (
              <>
                {menu.changeRole ? (
                  <DropdownMenuItem
                    icon="pencil"
                    onClick={() => flyout.open(member.userId)}
                  >
                    {t("changeRole")}
                  </DropdownMenuItem>
                ) : null}
                {menu.remove ? (
                  <DropdownMenuItem
                    icon="trash"
                    tone="danger"
                    disabled={menu.remove === "only-owner"}
                    {...(menu.remove === "only-owner"
                      ? { disabledReason: t("onlyOwner") }
                      : {})}
                    onClick={() => void actions.remove(member)}
                  >
                    {t("remove")}
                  </DropdownMenuItem>
                ) : null}
                {menu.leave ? (
                  <DropdownMenuItem
                    icon="sign-out"
                    tone="danger"
                    disabled={menu.leave === "only-owner"}
                    {...(menu.leave === "only-owner"
                      ? { disabledReason: t("onlyOwner") }
                      : {})}
                    onClick={() => void actions.leave()}
                  >
                    {t("leave")}
                  </DropdownMenuItem>
                ) : null}
              </>
            );
          }}
          rowMenuLabel={({ member }) =>
            t("menuLabel", { name: member.displayName })
          }
          empty={
            <EmptyState
              icon="search"
              title={t("filteredTitle")}
              description={t("filteredDescription")}
              action={
                <Button variant="secondary" onClick={() => change({ q: "" })}>
                  {t("clearFilters")}
                </Button>
              }
            />
          }
        />
      </Section>
      <MemberFlyout
        member={open}
        actor={actor}
        onlyOwner={open ? isOnlyOwner(members, open.userId) : false}
        busy={open !== null && actions.pending === open.userId}
        onOpenChange={(next) => {
          if (!next) closeOnce();
        }}
        onChangeRole={actions.changeRole}
        onRemove={actions.remove}
      />
      {actions.dialog}
    </>
  );
}

/**
 * The members section while the page loads: its title and the table's
 * skeleton rows, shaped like the table (the menu column too).
 */
export function TeamMembersSkeleton() {
  const t = useT("workspace.team");
  const columns = useColumns("");
  return (
    <Section title={t("membersTitle")}>
      <DataTable<MemberRow>
        label={t("tableLabel")}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.member.userId}
        rowMenu={() => null}
        rowMenuLabel={() => ""}
        loading
        loadingRows={4}
        empty={<Spinner label={t("loading")} />}
      />
    </Section>
  );
}
