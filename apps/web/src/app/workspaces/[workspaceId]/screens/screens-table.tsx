"use client";

import { Button } from "@netrics/ui/components/button";
import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableColumn,
  type DataTableHandle,
  type SortState,
} from "@netrics/ui/components/data-table";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Spinner } from "@netrics/ui/components/spinner";
import {
  StatTile,
  StatTileGroup,
  type StatTileTone,
} from "@netrics/ui/components/stat-tile";
import { Toolbar } from "@netrics/ui/components/toolbar";
import { sortRows } from "@netrics/ui/lib/sort-rows";
import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import {
  ScreenStatusChip,
  screenStatusLabels,
} from "@/components/build/screen-status-chip";
import { useConfirmation } from "@/components/confirm-dialog";
import {
  RELATIVE_TIME_LEAST_WIDTH,
  RelativeTime,
  useMinuteClock,
} from "@/components/page/relative-time";
import { ShallowLink } from "@/components/page/shallow-link";
import { useFlyoutParam } from "@/components/page/use-flyout-param";
import { useFocusAfterRemoval } from "@/components/page/use-focus-after-removal";
import { useListQuery } from "@/components/page/use-list-query";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { useUrlState } from "@/components/page/use-url-state";
import { apiErrorMessage, revokeDevice } from "@/lib/api";
import { dashboardHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { pickableDashboards } from "@/lib/project-pickers";
import { projectScope } from "@/lib/project-scope";
import { isScreenOnline } from "@/lib/app-nav";
import { screenState, type ScreenState } from "@/lib/screens";

import {
  filterScreens,
  parseScreenQuery,
  parseScreenSort,
  SCREEN_SHOWS,
  screenCounts,
  screenQueryParams,
  type ScreenShow,
  type ScreenSort,
} from "./screen-filters";
import { PairFlyout } from "./pair-flyout";
import { ScreenFlyout } from "./screen-flyout";
import { withRevoked, type ScreenRow } from "./screen-rows";

/*
 * The Screens list's client parts (spec "Screens", the list page): the
 * header with "3 of 5 online" and Pair screen, the filter tiles (All,
 * Online, Offline, and Revoked while any exists), the toolbar with the
 * search, the table, and a screen's flyout. The server page loads the
 * workspace's screens as serialisable rows; the list is whole, so tiles,
 * search and sort run here. The tiles count the whole list (the Build
 * area's rule); the toolbar's count says what the search leaves.
 *
 * Tile, search and sort are URL state written in place (useListQuery,
 * `?show=&q=&sort=`); a screen's flyout is URL state pushed
 * (useFlyoutParam, `?screen=<id>`): the row's link and Edit in its menu
 * open it, Back closes it, a reload keeps it, and an id that no longer
 * exists shows the list with an error notice and drops the parameter.
 *
 * Revoke asks first (useConfirmation), then shows the screen revoked at
 * once (withRevoked, #835): it leaves the tile it was under, the Revoked
 * tile counts it, and the focus moves to the next row's link (or Pair
 * screen) while the page's data reloads.
 */

const TILE_TONES: Record<ScreenShow, StatTileTone> = {
  all: "default",
  online: "ok",
  offline: "error",
  revoked: "default",
};

/** Status sorts the problems first: offline, away, online, revoked. */
const STATUS_ORDER: Record<ScreenState, number> = {
  offline: 0,
  away: 1,
  online: 2,
  revoked: 3,
};

type ScreenDashboard = { id: string; name: string; projectId: string | null };

/** The columns; the same for the table and its skeleton. */
function useColumns(): DataTableColumn<ScreenRow>[] {
  const t = useT("screens");
  const locale = useLocale();
  return useMemo(
    () => [
      {
        id: "name",
        label: t("columns.screen"),
        role: "primary",
        priority: "always",
        // A long name is cut here (whole in its title and the flyout) so
        // the dashboard's name keeps a share of the row.
        maxWidth: 20,
        cell: (row) => (
          <DataTableName
            title={row.name}
            description={row.platform ?? undefined}
          />
        ),
        sortValue: (row) => row.name,
      },
      {
        id: "status",
        label: t("columns.status"),
        role: "status",
        // The longest words a chip can say ("Last opened …"): on a phone
        // the chip goes under the name (#1180).
        minWidth: chipLeastWidth(screenStatusLabels(t)),
        cell: (row) => (
          <ScreenStatusChip
            state={row.state}
            lastSeenAt={row.lastSeenAt}
            locale={locale}
          />
        ),
        sortValue: (row) => STATUS_ORDER[row.state],
      },
      {
        id: "dashboard",
        label: t("columns.dashboard"),
        width: "fill",
        minWidth: 10,
        // Stacked rows say it in their phoneDetail.
        omittable: true,
        cell: (row) =>
          row.dashboard ? (
            row.dashboard.name
          ) : (
            <span className="text-ink-muted">{t("noDashboard")}</span>
          ),
        truncate: (row) => row.dashboard?.name ?? t("noDashboard"),
      },
      {
        id: "lastSeen",
        label: t("columns.lastSeen"),
        minWidth: RELATIVE_TIME_LEAST_WIDTH,
        omittable: true,
        // A handheld's chip already says when it was last opened: once.
        cell: (row) =>
          row.state === "away" ? null : (
            <RelativeTime value={row.lastSeenAt} locale={locale} />
          ),
        sortValue: (row) =>
          row.lastSeenAt === null ? null : Date.parse(row.lastSeenAt),
      },
      // App and Display: facts for a wide window, the first to give way,
      // and left off the row's line then (each screen's flyout has them):
      // a narrow row stays name, status, dashboard and last seen.
      {
        id: "app",
        label: t("columns.app"),
        priority: "low",
        omittable: true,
        cell: (row) => row.app ?? "—",
      },
      {
        id: "display",
        label: t("columns.display"),
        priority: "low",
        omittable: true,
        cell: (row) => row.display ?? "—",
      },
    ],
    [t, locale],
  );
}

function useSortLabels() {
  const t = useT("screens");
  return {
    label: t("sortBy.label"),
    ascending: t("sortBy.ascending"),
    descending: t("sortBy.descending"),
  };
}

/**
 * Pair screen: opens the pairing flyout (`?pair=1`) in place, a history
 * entry of its own; disabled with its reason for a role that cannot pair.
 */
function PairScreen({
  href,
  reason,
  testId,
}: {
  /** The page with the pairing flyout open (its filters kept). */
  href: string;
  /** Why the role cannot pair; null when it can. */
  reason: string | null;
  testId?: string;
}) {
  const t = useT("screens");
  return reason === null ? (
    <Button icon="plus" asChild>
      <ShallowLink href={href} data-testid={testId}>
        {t("pairScreen")}
      </ShallowLink>
    </Button>
  ) : (
    <Button icon="plus" disabled disabledReason={reason} data-testid={testId}>
      {t("pairScreen")}
    </Button>
  );
}

/**
 * Pair screen is in the header and in its pinned bar: the one in reach
 * (the other is inert).
 */
function reachablePairScreen(): HTMLElement | null {
  return (
    [
      ...document.querySelectorAll<HTMLElement>('[data-testid="pair-screen"]'),
    ].find((element) => !element.closest("[inert]")) ?? null
  );
}

export function ScreensTable({
  workspaceId,
  workspaceName,
  rows: given,
  manageReason,
  dashboards,
  projects,
  activeProjectId,
}: {
  workspaceId: string;
  /** This workspace's name: the pairing form says the screen goes there. */
  workspaceName: string;
  rows: ScreenRow[];
  /** Why the role cannot pair, change or revoke screens; null when it can. */
  manageReason: string | null;
  /** Every dashboard, for the flyout's dashboard choice (#573). */
  dashboards: ScreenDashboard[];
  projects: ReadonlyArray<{ id: string; archivedAt: string | null }>;
  activeProjectId: string | null;
}) {
  const t = useT("screens");
  const common = useT("common");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const confirm = useConfirmation();
  const canManage = manageReason === null;
  const columns = useColumns();
  const sortLabels = useSortLabels();

  // Screens revoked on this page, shown revoked until the data says so.
  const [revokedHere, setRevokedHere] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // A screen online when the page was read goes offline (or away) once
  // its last sign of life is older than the window, by the page's minute
  // clock, without a reload; the other states change only with new data.
  const clock = useMinuteClock();
  const aged = useMemo(
    () =>
      clock === null
        ? given
        : given.map((row) =>
            row.state === "online" && !isScreenOnline(row.device, clock)
              ? { ...row, state: screenState(row.device, clock) }
              : row,
          ),
    [given, clock],
  );
  const rows = useMemo(
    () => withRevoked(aged, revokedHere, Date.now()),
    [aged, revokedHere],
  );
  const markRevoked = (id: string) =>
    setRevokedHere((current) => new Set(current).add(id));

  const { query, change, type } = useListQuery(
    (params) => ({
      ...parseScreenQuery({
        show: params.get("show") ?? undefined,
        q: params.get("q") ?? undefined,
      }),
      sort: parseScreenSort(params.get("sort") ?? undefined),
    }),
    screenQueryParams,
  );
  const flyout = useFlyoutParam("screen", {
    valid: (id) => given.some((row) => row.id === id),
    invalidNotice: t("notFound"),
  });
  // Pairing (`?pair=1&dashboard=&code=`): only for a role that may pair;
  // anyone else who opens such a link gets the list and a notice.
  const pair = useFlyoutParam("pair", {
    also: ["dashboard", "code"],
    valid: (value) => canManage && value === "1",
    ...(canManage ? {} : { invalidNotice: t("cannotManage") }),
  });
  const url = useUrlState();
  const pairing = pair.value !== null;
  const pairInitial = {
    ...(url.get("code") ? { code: url.get("code")! } : {}),
    ...(url.get("dashboard") ? { dashboardId: url.get("dashboard")! } : {}),
  };
  // What a new screen may show: the active project's and unassigned
  // dashboards (#573), as the screen flyout's choice.
  const scope = useMemo(
    () => projectScope(activeProjectId, projects),
    [activeProjectId, projects],
  );
  const pairDashboards = useMemo(
    () =>
      pickableDashboards(dashboards, scope, null).map(({ id, name }) => ({
        id,
        name,
      })),
    [dashboards, scope],
  );
  const pairHref = pair.href("1");
  // A code a link brought is read once (the flyout keeps it), then taken
  // out of the address bar in place: Back and a reload never offer it
  // again, and it stays in the URL only until the page has loaded.
  const linkCode = pairing ? url.get("code") : null;
  const { shallow } = url;
  useEffect(() => {
    if (linkCode !== null) shallow({ code: null }, "replace");
  }, [linkCode, shallow]);

  const counts = useMemo(() => screenCounts(rows), [rows]);
  // Revoked only while one exists: `?show=revoked` without one is All.
  const show: ScreenShow =
    query.show === "revoked" && counts.revoked === 0 ? "all" : query.show;
  const q = useDeferredValue(query.q);
  const shown = useMemo(() => filterScreens(rows, show, q), [rows, show, q]);
  const sort: ScreenSort = query.sort;
  const sorted = useMemo(() => {
    const column = columns.find((c) => c.id === sort.columnId);
    return column?.sortValue
      ? sortRows(shown, column.sortValue, sort.direction, locale)
      : shown;
  }, [columns, shown, sort, locale]);
  const number = new Intl.NumberFormat(locale);
  const filtered = show !== "all" || q.trim() !== "";
  const tiles = SCREEN_SHOWS.filter(
    (tile) => tile !== "revoked" || counts.revoked > 0,
  );

  // One request at a time from the rows: a double click revokes once.
  const busy = useRef(false);
  // After a revoke: once the revoked row has left the list and the layers
  // (the question, the flyout) have given the focus back, the next row's
  // link, the one before, or Pair screen.
  const table = useRef<DataTableHandle>(null);
  const moveFocusAfter = useFocusAfterRemoval(
    sorted,
    (row) => row.id,
    // The link of row `next`, else Pair screen.
    (next) =>
      next ? (table.current?.rowControl(next) ?? null) : reachablePairScreen(),
  );
  // After pairing: the new screen's row link takes the focus once the
  // page's data has it and the flyout is closed, unless the person has
  // moved on. Not moved on: the focus is still in the closing flyout, on
  // Pair screen (where the flyout hands it back) or nowhere.
  const [pairedHere, setPairedHere] = useState<string | null>(null);
  useEffect(() => {
    if (!pairedHere || pairing) return;
    if (!given.some((row) => row.id === pairedHere)) return;
    setPairedHere(null);
    const active = document.activeElement;
    const movedOn =
      active !== null &&
      active !== document.body &&
      !active.closest('[data-testid="pair-screen"], [role="dialog"]');
    if (movedOn) return;
    table.current?.rowControl(pairedHere)?.focus();
  }, [pairedHere, pairing, given]);

  /**
   * A screen revoked (from its row's menu or its flyout): shown revoked
   * at once, said, and the focus, which was on the row's menu or in the
   * flyout and leaves with the row, moves to the next row's link (or the
   * one before), else Pair screen.
   */
  function revoked(row: ScreenRow) {
    const at = sorted.findIndex((other) => other.id === row.id);
    const next = sorted[at + 1] ?? sorted[at - 1] ?? null;
    moveFocusAfter(row.id, next?.id ?? null);
    markRevoked(row.id);
    notify({ kind: "success", title: t("revoked", { name: row.name }) });
    refreshRoute();
  }

  /**
   * A save in the flyout found the screen revoked elsewhere (#1271): the
   * flyout says so and reads the list again. The row leaves All with it,
   * so the focus moves on as after a revoke here, once the flyout closes;
   * nothing is marked or said here.
   */
  function revokedElsewhere(id: string) {
    const at = sorted.findIndex((other) => other.id === id);
    if (at < 0) return;
    const next = sorted[at + 1] ?? sorted[at - 1] ?? null;
    moveFocusAfter(id, next?.id ?? null);
  }

  /**
   * Revoke, from a row's menu or the screen's flyout: asks, sends
   * (`onSending` once it does), then shows it revoked. True when it was.
   */
  async function revoke(
    row: ScreenRow,
    onSending?: () => void,
  ): Promise<boolean> {
    if (busy.current || !canManage) return false;
    busy.current = true;
    try {
      const sure = await confirm.ask({
        title: t("revokeTitle", { name: row.name }),
        text: t("revokeText"),
        confirm: t("revokeConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) return false;
      onSending?.();
      await revokeDevice(workspaceId, row.id);
      revoked(row);
      return true;
    } catch (cause) {
      notify({ kind: "error", title: apiErrorMessage(cause, locale) });
      return false;
    } finally {
      busy.current = false;
    }
  }

  const hasScreens = rows.length > 0;
  const empty = !hasScreens ? (
    <EmptyState
      icon="screen"
      title={t("emptyTitle")}
      description={canManage ? t("emptyDescription") : t("emptyViewer")}
      action={
        canManage ? <PairScreen href={pairHref} reason={null} /> : undefined
      }
    />
  ) : (
    <EmptyState
      icon="search"
      title={t("filteredTitle")}
      description={t("filteredDescription")}
      action={
        <Button
          variant="secondary"
          onClick={() => change({ ...query, show: "all", q: "" })}
        >
          {t("clearFilters")}
        </Button>
      }
    />
  );

  const open = flyout.value
    ? (rows.find((row) => row.id === flyout.value) ?? null)
    : null;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={
          counts.all === 0
            ? t("descriptionNone")
            : t("description", {
                online: number.format(counts.online),
                total: number.format(counts.all),
              })
        }
        primaryAction={
          <PairScreen
            href={pairHref}
            reason={manageReason}
            testId="pair-screen"
          />
        }
      />
      {hasScreens ? (
        <>
          <StatTileGroup label={t("tilesLabel")}>
            {tiles.map((tile) => (
              <StatTile
                key={tile}
                label={t(`tiles.${tile}`)}
                value={number.format(counts[tile])}
                description={t(`tileDescriptions.${tile}`)}
                tone={TILE_TONES[tile]}
                pressed={show === tile}
                // A single choice: pressing the chosen tile again is All.
                onPressedChange={(on) =>
                  change({ ...query, show: on ? tile : "all" })
                }
              />
            ))}
          </StatTileGroup>
          <Toolbar
            label={t("toolbarLabel")}
            search={{
              value: query.q,
              onValueChange: (next) => type({ ...query, q: next }),
              label: t("searchLabel"),
              placeholder: t("searchPlaceholder"),
              clearLabel: t("clearSearch"),
            }}
            count={
              filtered
                ? t("countOf", {
                    shown: number.format(shown.length),
                    total: number.format(
                      show === "revoked" ? counts.revoked : counts.all,
                    ),
                  })
                : t("count", { count: counts.all })
            }
          />
        </>
      ) : null}
      <DataTable<ScreenRow>
        ref={table}
        label={t("tableLabel")}
        sortByLabels={sortLabels}
        columns={columns}
        rows={sorted}
        rowKey={(row) => row.id}
        locale={locale}
        sort={sort}
        onSortChange={(next: SortState) =>
          change({
            ...query,
            sort: parseScreenSort(
              `${next.direction === "desc" ? "-" : ""}${next.columnId}`,
            ),
          })
        }
        rowLink={(row, content) => (
          <ShallowLink href={flyout.href(row.id)} data-screen-id={row.id}>
            {content}
          </ShallowLink>
        )}
        rowMenu={(row) => (
          <>
            <DropdownMenuItem
              icon="pencil"
              render={<ShallowLink href={flyout.href(row.id)} />}
            >
              {canManage && row.state !== "revoked"
                ? t("menu.edit")
                : t("menu.view")}
            </DropdownMenuItem>
            {row.dashboard ? (
              <DropdownMenuItem
                icon="dashboard"
                render={
                  <Link href={dashboardHref(workspaceId, row.dashboard.id)} />
                }
              >
                {t("menu.openDashboard")}
              </DropdownMenuItem>
            ) : null}
            {canManage && row.state !== "revoked" ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  icon="close"
                  tone="danger"
                  onClick={() => void revoke(row)}
                >
                  {t("menu.revoke")}
                </DropdownMenuItem>
              </>
            ) : null}
          </>
        )}
        rowMenuLabel={(row) => t("menuLabel", { name: row.name })}
        // Stacked rows: the dashboard and when it was last seen (a
        // handheld's time is in its chip), the second line under name and
        // status (spec "Screens", Phone).
        phoneDetail={(row) => (
          <>
            {row.dashboard?.name ?? t("noDashboard")}
            {row.lastSeenAt && row.state !== "away" ? (
              <>
                {" · "}
                <RelativeTime value={row.lastSeenAt} locale={locale} />
              </>
            ) : null}
          </>
        )}
        empty={empty}
      />
      <ScreenFlyout
        workspaceId={workspaceId}
        row={open}
        dashboards={dashboards}
        scope={scope}
        canManage={canManage}
        onOpenChange={(next) => (next ? undefined : flyout.close())}
        onRevoke={revoke}
        onRevokedElsewhere={revokedElsewhere}
      />
      {canManage ? (
        <PairFlyout
          workspaceId={workspaceId}
          workspaceName={workspaceName}
          open={pairing}
          onOpenChange={(next) => (next ? undefined : pair.close())}
          dashboards={pairDashboards}
          initial={pairInitial}
          onPaired={(screen) => {
            setPairedHere(screen.deviceId);
            refreshRoute();
          }}
        />
      ) : null}
      {confirm.dialog}
    </>
  );
}

/**
 * The Screens list while it loads, shaped like the page so nothing jumps
 * when it arrives: the tiles without figures, the toolbar and the
 * table's skeleton rows.
 */
export function ScreensTableSkeleton() {
  const t = useT("screens");
  const columns = useColumns();
  const sortLabels = useSortLabels();
  return (
    <>
      <StatTileGroup
        label={t("tilesLabel")}
        // The loaded group's shape on a phone (its tiles are filters).
        phoneLayout="compact"
        aria-busy="true"
      >
        {(["all", "online", "offline"] as const).map((tile) => (
          <StatTile
            key={tile}
            label={t(`tiles.${tile}`)}
            value="–"
            description={t(`tileDescriptions.${tile}`)}
            tone={TILE_TONES[tile]}
          />
        ))}
      </StatTileGroup>
      <Toolbar
        label={t("toolbarLabel")}
        search={{
          value: "",
          onValueChange: () => {},
          label: t("searchLabel"),
          placeholder: t("searchPlaceholder"),
          clearLabel: t("clearSearch"),
        }}
        actions={<Spinner label={t("loading")} />}
      />
      <DataTable<ScreenRow>
        label={t("tableLabel")}
        sortByLabels={sortLabels}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        // The menu column too, so the rows keep their shape.
        rowMenu={() => null}
        rowMenuLabel={() => ""}
        loading
        loadingRows={5}
        empty={null}
      />
    </>
  );
}
