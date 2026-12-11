"use client";

import type { ConnectionAuthState, ConnectionHealth } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableColumn,
  type SortState,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Pagination } from "@netrics/ui/components/pagination";
import { Spinner } from "@netrics/ui/components/spinner";
import {
  StatTile,
  StatTileGroup,
  type StatTileTone,
} from "@netrics/ui/components/stat-tile";
import { Toolbar } from "@netrics/ui/components/toolbar";
import { sortRows } from "@netrics/ui/lib/sort-rows";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";

import { ConnectionStatusChip } from "@/components/data-area/connection-status-chip";
import { ConnectorMark } from "@/components/data-area/connector-mark";
import { RelativeTime } from "@/components/data-area/relative-time";
import { useUrlState } from "@/components/data-area/use-url-state";
import { useLocale, useT } from "@/lib/i18n/client";

import {
  filterSources,
  parseSourceQuery,
  SOURCE_FILTERS,
  sourceCounts,
  sourceFilterOf,
  sourceQueryParams,
  type SourceFilter,
  type SourceQuery,
} from "./source-filters";

/*
 * The Connected list's client parts (spec "List page", plan Task 12): the
 * filter tiles, the toolbar with the search, and the sources table. The
 * server page loads the workspace's sources (of the active project) as
 * serialisable rows; the list is whole, so filter, search and sort run
 * here, and the tiles and the table count the same rows (a pressed
 * tile's figure is the table's total).
 *
 * Filter and search are URL state (`?filter=&q=`) the router knows: they
 * are read from useSearchParams and written in place with
 * useUrlState().shallow (history.replaceState(null, …), as Next
 * documents), so a reload, Back from a source, a refresh (language or
 * project switch) and a shared link all show what the URL says, without
 * a server round trip or a history entry per keystroke. The list holds
 * the same values as state so typing stays immediate; a tile writes at
 * once, the search once typing pauses (Safari limits history writes) or
 * when the field loses the focus.
 */

/** A query as one comparable value (the URL's, or this list's last write). */
const keyOf = (query: SourceQuery) =>
  JSON.stringify({
    filter: query.filter,
    search: query.search,
    page: query.page,
    sort: query.sort,
  });

/** How long typing must pause before the search goes into the URL. */
const SEARCH_WRITE_MS = 250;

/**
 * Rows per page. The list is whole on the client, but a page of 500
 * rows (each with its menu and time tooltips) is slow to change on a
 * slow device: a tile took 3.4 s at 6× CPU throttling. Sorted first,
 * then paged.
 */
const PAGE_SIZE = 50;

/** A source as the list shows it; serialisable, from the server page. */
export type SourceRow = {
  id: string;
  name: string;
  /** Its connector, the key of the page's logos. */
  connectorId: string;
  connectorName: string;
  /** "1.4.0", or "v3" for a custom API. */
  version: string;
  setupPending: boolean;
  state: {
    health: ConnectionHealth;
    authState: ConnectionAuthState;
    lastSuccessAt: string | null;
    nextDueAt: string | null;
    rateLimitedUntil: string | null;
  };
};

const TILE_TONES: Record<SourceFilter, StatTileTone> = {
  all: "default",
  healthy: "ok",
  attention: "error",
  setup: "default",
};

/** Status sorts the problems first, then setups, then healthy ones. */
const STATUS_ORDER: Record<Exclude<SourceFilter, "all">, number> = {
  attention: 0,
  setup: 1,
  healthy: 2,
};

function useListText() {
  return useT("sources.connectedList");
}

const connectionHref = (workspaceId: string, id: string, tab?: string) =>
  `/workspaces/${workspaceId}/connections/${id}${tab ? `?tab=${tab}` : ""}`;

/** Why a source does not sync until someone acts, or null. */
function usePausedReason() {
  const t = useT("formats.nextSync");
  return useCallback(
    (row: SourceRow): string | null =>
      row.setupPending
        ? null
        : row.state.authState === "needs_reauthorization"
          ? t("pausedReconnect")
          : row.state.authState === "auth_failed"
            ? t("pausedCredentials")
            : null,
    [t],
  );
}

/**
 * When the next sync runs, none before setup. While credentials fail it
 * is "Paused"; why is the line under the row's name, in reach of every
 * reader.
 */
function NextSync({ row, locale }: { row: SourceRow; locale: string }) {
  const list = useListText();
  const paused = usePausedReason();
  if (row.setupPending) return <>—</>;
  if (paused(row)) return <>{list("nextSyncPaused")}</>;
  return <RelativeTime value={row.state.nextDueAt} locale={locale} />;
}

/**
 * The status column's least width: its longest chip, over every state
 * (and "Finish setup"), so the loaded table and its skeleton give way at
 * the same width. A rate limit's long words are left out: such a chip is
 * cut rather than stack every row.
 */
/** Every state a source's chip can say (checked against the contract). */
const HEALTH_STATES = Object.keys({
  ok: true,
  auth_failed: true,
  needs_reauthorization: true,
  outage: true,
  pending: true,
} satisfies Record<ConnectionHealth, true>) as ConnectionHealth[];

function useStatusWidth(): number {
  const states = useT("health.states");
  const workspace = useT("workspace");
  return useMemo(
    () =>
      chipLeastWidth([
        ...HEALTH_STATES.map((health) => states(health)),
        workspace("finishSetup"),
      ]),
    [states, workspace],
  );
}

/** The columns; the same for the table and its skeleton. */
function useColumns(
  logos: Record<string, string>,
): DataTableColumn<SourceRow>[] {
  const statusWidth = useStatusWidth();
  const t = useListText();
  const locale = useLocale();
  const paused = usePausedReason();
  return useMemo(
    () => [
      {
        id: "name",
        header: t("columns.name"),
        role: "primary",
        priority: "always",
        cell: (row) => (
          <DataTableName
            icon={
              <ConnectorMark
                name={row.connectorName}
                logo={logos[row.connectorId]}
              />
            }
            title={row.name}
            description={paused(row) ?? undefined}
          />
        ),
        sortValue: (row) => row.name,
      },
      {
        id: "connector",
        header: t("columns.connector"),
        minWidth: 8,
        // A fill column: the name comes first (it grows to its widest
        // name before this one gets spare width). Gives way first, then
        // on the row's line.
        priority: "low",
        // The connector's name only: its version is on the source's own
        // page (header and Settings).
        cell: (row) => row.connectorName,
        truncate: (row) => row.connectorName,
      },
      {
        id: "status",
        header: t("columns.status"),
        role: "status",
        cell: (row) => (
          <ConnectionStatusChip
            health={row.state.health}
            setupPending={row.setupPending}
            rateLimitedUntil={row.state.rateLimitedUntil}
            connectorName={row.connectorName}
          />
        ),
        sortValue: (row) => STATUS_ORDER[sourceFilterOf(row)],
        minWidth: statusWidth,
      },
      {
        id: "lastSuccess",
        header: t("columns.lastSuccess"),
        minWidth: 5.5,
        // Stacked rows say it in their phoneDetail.
        omittable: true,
        cell: (row) => (
          <RelativeTime value={row.state.lastSuccessAt} locale={locale} />
        ),
        sortValue: (row) =>
          row.state.lastSuccessAt === null
            ? null
            : Date.parse(row.state.lastSuccessAt),
      },
      {
        id: "nextSync",
        header: t("columns.nextSync"),
        minWidth: 5.5,
        priority: "low",
        cell: (row) => <NextSync row={row} locale={locale} />,
      },
    ],
    [t, locale, logos, paused, statusWidth],
  );
}

/**
 * The page's body: tiles, toolbar and table, or only the table with the
 * first-use empty state while the workspace has no source.
 */
export function ConnectedList({
  workspaceId,
  rows,
  logos,
  canCreate,
}: {
  workspaceId: string;
  rows: SourceRow[];
  /** Each connector's logo (SVG) by connector id, sent once per connector. */
  logos: Record<string, string>;
  canCreate: boolean;
}) {
  const t = useListText();
  const locale = useLocale();
  const params = useSearchParams();
  const { shallow, href } = useUrlState();
  const inUrl = parseSourceQuery({
    filter: params.get("filter") ?? undefined,
    q: params.get("q") ?? undefined,
    page: params.get("page") ?? undefined,
    sort: params.get("sort") ?? undefined,
  });
  const urlKey = keyOf(inUrl);
  const [query, setQuery] = useState<SourceQuery>(inUrl);
  // What the URL holds as far as this list knows: its own writes are not
  // news; anything else (Back, a link, a refresh) is adopted.
  const known = useRef(urlKey);
  useEffect(() => {
    if (urlKey === known.current) return;
    known.current = urlKey;
    setQuery(JSON.parse(urlKey) as SourceQuery);
  }, [urlKey]);

  const pendingWrite = useRef<ReturnType<typeof setTimeout> | null>(null);
  const write = useCallback(
    (next: SourceQuery) => {
      if (pendingWrite.current !== null) clearTimeout(pendingWrite.current);
      pendingWrite.current = null;
      known.current = keyOf(next);
      shallow(sourceQueryParams(next));
    },
    [shallow],
  );
  const latest = useRef(query);
  latest.current = query;
  const flush = useCallback(() => {
    if (pendingWrite.current !== null) write(latest.current);
  }, [write]);
  // A search still waiting is written when the document goes away (a
  // reload, a link to another site, the tab closed): the entry is still
  // this page's then. Browser Back inside the app cannot be caught before
  // the entry changes (popstate fires after), so a search typed less than
  // 250 ms before it, with the focus still in the field, is not kept.
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [flush]);
  // Leaving the page in the app drops a write still waiting: the URL is
  // another page's by then.
  useEffect(
    () => () => {
      if (pendingWrite.current !== null) clearTimeout(pendingWrite.current);
    },
    [],
  );

  const change = (next: SourceQuery) => {
    setQuery(next);
    write(next);
  };
  const typeSearch = (search: string) => {
    const next = { ...query, search, page: 1 };
    setQuery(next);
    if (pendingWrite.current !== null) clearTimeout(pendingWrite.current);
    pendingWrite.current = setTimeout(() => write(next), SEARCH_WRITE_MS);
  };
  // A single choice: pressing the chosen tile again goes back to All.
  const choose = (filter: SourceFilter) => {
    if (filter !== query.filter) change({ ...query, filter, page: 1 });
  };

  // One search for the rows, the tiles and the count in each render;
  // typing stays quick in a long list, the rows follow a moment later.
  const search = useDeferredValue(query.search);
  const counts = useMemo(() => sourceCounts(rows, search), [rows, search]);
  const shown = useMemo(
    () => filterSources(rows, query.filter, search),
    [rows, query.filter, search],
  );
  const columns = useColumns(logos);
  const paused = usePausedReason();
  // Sorted across the whole list, then the page of it.
  const sort = query.sort;
  const sorted = useMemo(() => {
    const column = columns.find((c) => c.id === sort.columnId);
    return column?.sortValue
      ? sortRows(shown, column.sortValue, sort.direction, locale)
      : shown;
  }, [columns, shown, sort, locale]);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const from = (page - 1) * PAGE_SIZE;
  const visible = sorted.slice(from, from + PAGE_SIZE);
  const number = new Intl.NumberFormat(locale);
  const filtered = query.filter !== "all" || search.trim() !== "";
  const hasSources = rows.length > 0;

  const empty = !hasSources ? (
    <EmptyState
      icon="plug"
      title={t("emptyTitle")}
      description={t("emptyDescription")}
      action={
        canCreate ? (
          <Button icon="plus" asChild>
            <Link href={`/workspaces/${workspaceId}/connections/new`}>
              {t("addSource")}
            </Link>
          </Button>
        ) : undefined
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
          onClick={() =>
            change({ ...query, filter: "all", search: "", page: 1 })
          }
        >
          {t("clearFilters")}
        </Button>
      }
    />
  );

  return (
    <>
      {hasSources ? (
        <>
          <StatTileGroup label={t("tilesLabel")}>
            {(["all", ...SOURCE_FILTERS] as const).map((filter) => (
              <StatTile
                key={filter}
                label={t(`tiles.${filter}`)}
                value={number.format(counts[filter])}
                description={t(`tileDescriptions.${filter}`)}
                tone={TILE_TONES[filter]}
                pressed={query.filter === filter}
                onPressedChange={(on) => choose(on ? filter : "all")}
              />
            ))}
          </StatTileGroup>
          {/* A search still waiting goes into the URL as soon as the
              focus leaves the field (to open a source, say). */}
          <div className="contents" onBlur={flush}>
            <Toolbar
              label={t("toolbarLabel")}
              search={{
                value: query.search,
                onValueChange: typeSearch,
                label: t("searchLabel"),
                placeholder: t("searchPlaceholder"),
                clearLabel: t("clearSearch"),
              }}
              count={
                filtered
                  ? t("countOf", {
                      shown: number.format(shown.length),
                      total: number.format(rows.length),
                    })
                  : t("count", { count: rows.length })
              }
            />
          </div>
        </>
      ) : null}
      <DataTable<SourceRow>
        label={t("tableLabel")}
        sortBy={{
          label: t("sortBy.label"),
          ascending: t("sortBy.ascending"),
          descending: t("sortBy.descending"),
        }}
        columns={columns}
        rows={visible}
        rowKey={(row) => row.id}
        locale={locale}
        sort={sort}
        onSortChange={(next: SortState) =>
          change({
            ...query,
            page: 1,
            sort: parseSourceQuery({
              sort: `${next.direction === "desc" ? "-" : ""}${next.columnId}`,
            }).sort,
          })
        }
        rowLink={(row, content) => (
          <Link href={connectionHref(workspaceId, row.id)} prefetch={false}>
            {content}
          </Link>
        )}
        rowMenu={(row) => (
          <>
            <DropdownMenuItem
              icon="arrow-up-right"
              render={<Link href={connectionHref(workspaceId, row.id)} />}
            >
              {t("menu.open")}
            </DropdownMenuItem>
            <DropdownMenuItem
              icon="refresh"
              render={
                <Link href={connectionHref(workspaceId, row.id, "sync")} />
              }
            >
              {t("menu.sync")}
            </DropdownMenuItem>
            <DropdownMenuItem
              icon="settings"
              render={
                <Link href={connectionHref(workspaceId, row.id, "settings")} />
              }
            >
              {t("menu.settings")}
            </DropdownMenuItem>
          </>
        )}
        rowMenuLabel={(row) => t("menuLabel", { name: row.name })}
        // Stacked rows: the last success, and a paused source's reason
        // whole (the line under its name is cut there). The connector and
        // the next sync are on the row's line.
        phoneDetail={(row) => {
          const reason = paused(row);
          if (!row.state.lastSuccessAt && !reason) return null;
          return (
            <>
              {row.state.lastSuccessAt ? (
                <RelativeTime value={row.state.lastSuccessAt} locale={locale} />
              ) : null}
              {/* Read once: the row link's name already holds it. */}
              {reason ? (
                <span aria-hidden="true">
                  {row.state.lastSuccessAt ? ` · ${reason}` : reason}
                </span>
              ) : null}
            </>
          );
        }}
        empty={empty}
        footer={
          pageCount > 1 ? (
            <Pagination
              label={t("pagesLabel")}
              page={page}
              pageCount={pageCount}
              rangeText={t("range", {
                from: number.format(from + 1),
                to: number.format(from + visible.length),
                total: number.format(sorted.length),
              })}
              previousLabel={t("previous")}
              nextLabel={t("next")}
              pageLabel={(n) => t("page", { page: n })}
              link={(n, props) => (
                <PageLink
                  href={href({ page: n === 1 ? null : String(n) })}
                  onFollow={() => change({ ...query, page: n })}
                  {...props}
                />
              )}
            />
          ) : undefined
        }
      />
    </>
  );
}

/**
 * A page of the list: a real link (Cmd/Ctrl and middle clicks open it
 * elsewhere); a plain click changes the page in place, without a
 * navigation.
 */
function PageLink({
  href,
  onFollow,
  ...props
}: { href: string; onFollow: () => void } & Record<string, unknown>) {
  return (
    <Link
      href={href}
      prefetch={false}
      scroll={false}
      {...props}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onFollow();
      }}
    />
  );
}

const NO_LOGOS: Record<string, string> = {};

/**
 * The Connected list while it loads, shaped like the page so nothing
 * jumps when it arrives: the tiles without figures, the toolbar and the
 * table's skeleton rows.
 */
export function ConnectedListSkeleton() {
  const t = useListText();
  const columns = useColumns(NO_LOGOS);
  return (
    <>
      <StatTileGroup label={t("tilesLabel")} aria-busy="true">
        {(["all", ...SOURCE_FILTERS] as const).map((filter) => (
          <StatTile
            key={filter}
            label={t(`tiles.${filter}`)}
            value="–"
            description={t(`tileDescriptions.${filter}`)}
            tone={TILE_TONES[filter]}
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
      <DataTable<SourceRow>
        label={t("tableLabel")}
        sortBy={{
          label: t("sortBy.label"),
          ascending: t("sortBy.ascending"),
          descending: t("sortBy.descending"),
        }}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        // The menu column too, so the rows keep their shape.
        rowMenu={() => null}
        rowMenuLabel={() => ""}
        loading
        loadingRows={6}
        empty={null}
      />
    </>
  );
}
