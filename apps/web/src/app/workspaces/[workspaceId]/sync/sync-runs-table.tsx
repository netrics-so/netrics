"use client";

import type {
  WorkspaceSyncRun,
  WorkspaceSyncRunsResponse,
} from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Pagination } from "@netrics/ui/components/pagination";
import { Select } from "@netrics/ui/components/select";
import { Spinner } from "@netrics/ui/components/spinner";
import { StatTile, StatTileGroup } from "@netrics/ui/components/stat-tile";
import { Toolbar } from "@netrics/ui/components/toolbar";
import Link from "next/link";
import { useMemo } from "react";

import { PageLink } from "@/components/page/page-link";
import {
  RELATIVE_TIME_LEAST_WIDTH,
  RelativeTime,
} from "@/components/page/relative-time";
import {
  errorContent,
  SyncRunResultChip,
  useDuration,
  useErrorParts,
} from "@/components/data-area/sync-run-parts";
import { useUrlState } from "@/components/page/use-url-state";
import { useLocale, useT } from "@/lib/i18n/client";

import {
  DEFAULT_SYNC_FILTERS,
  SYNC_RANGES,
  syncHref,
  type SyncFilters,
  type SyncResultFilter,
} from "./sync-filters";

/*
 * The Sync health page's client parts (spec "Sync health"): the filter
 * tiles, the toolbar with the period and source filters, and the runs
 * table with its pagination. The server page loads the data; everything
 * here turns serialisable rows and catalog text into the library's
 * components.
 *
 * One period governs the page (controller ruling, fix round 1): the
 * tiles count the runs of the period, of the chosen source, and the
 * table lists the same runs, so a pressed tile's figure is the table's
 * total. Every result the table can be narrowed to has its tile.
 *
 * Filters change the URL (useUrlState, under the page's
 * UrlStateProvider): a change goes back to the first page, and while the
 * next view loads the current one stays and the toolbar shows a spinner.
 */

type Result = Exclude<SyncResultFilter, "all">;

function useSyncText() {
  return useT("sources.syncHealth");
}

export type SyncSummary = WorkspaceSyncRunsResponse["summary"];

const RESULT_TILES: { result: Result; tone: "ok" | "error" | "default" }[] = [
  { result: "succeeded", tone: "ok" },
  { result: "failed", tone: "error" },
  { result: "running", tone: "default" },
];

/**
 * The period's runs as filter tiles, a single choice: Runs is All
 * (pressed while no result filter is on), then one tile per result;
 * pressing the chosen tile again goes back to All. Sources failing only
 * counts.
 */
export function SyncTiles({
  summary,
  filters,
}: {
  summary: SyncSummary;
  filters: SyncFilters;
}) {
  const t = useSyncText();
  const locale = useLocale();
  const url = useUrlState();
  const number = new Intl.NumberFormat(locale);
  const period = t(`ranges.${filters.range}`);
  // A filter replaces the entry (packages/ui README, "Page patterns"):
  // Back leaves the page, not the last filter. All pressed again changes
  // nothing.
  const choose = (next: SyncResultFilter) => {
    if (next !== filters.result)
      url.set({ result: next === "all" ? null : next, page: null }, "replace");
  };
  return (
    // Compact on a phone, though one tile is a plain figure: the runs
    // under the five tiles are on the first screen (#1187).
    <StatTileGroup label={t("tilesLabel")} phoneLayout="compact">
      <StatTile
        label={t("tiles.runs")}
        value={number.format(summary.runs)}
        description={period}
        pressed={filters.result === "all"}
        onPressedChange={() => choose("all")}
      />
      {RESULT_TILES.map(({ result, tone }) => (
        <StatTile
          key={result}
          label={t(`results.${result}`)}
          value={number.format(summary[result])}
          description={period}
          tone={tone}
          pressed={filters.result === result}
          onPressedChange={(on) => choose(on ? result : "all")}
        />
      ))}
      <StatTile
        label={t("tiles.sourcesFailing")}
        value={number.format(summary.failingConnections)}
        description={t("tiles.sourcesFailingDescription")}
        tone={summary.failingConnections > 0 ? "error" : "default"}
      />
    </StatTileGroup>
  );
}

/** The period and source filters, how many runs match, and progress. */
export function SyncToolbar({
  filters,
  sources,
  total,
}: {
  filters: SyncFilters;
  sources: { id: string; name: string }[];
  total: number;
}) {
  const t = useSyncText();
  const url = useUrlState();
  return (
    <Toolbar
      label={t("toolbarLabel")}
      filters={
        <>
          <div className="w-48 max-w-full">
            <Select
              aria-label={t("rangeFilter")}
              value={filters.range}
              onValueChange={(value) =>
                url.set(
                  {
                    range: value === DEFAULT_SYNC_FILTERS.range ? null : value,
                    page: null,
                  },
                  "replace",
                )
              }
              options={SYNC_RANGES.map((range) => ({
                value: range,
                label: t(`ranges.${range}`),
              }))}
            />
          </div>
          <div className="w-56 max-w-full">
            <Select
              aria-label={t("sourceFilter")}
              value={filters.source ?? "all"}
              onValueChange={(value) =>
                url.set(
                  { source: value === "all" ? null : value, page: null },
                  "replace",
                )
              }
              options={[
                { value: "all", label: t("allSources") },
                ...sources.map((source) => ({
                  value: source.id,
                  label: source.name,
                })),
              ]}
            />
          </div>
        </>
      }
      count={t("count", { count: total })}
      actions={url.pending ? <Spinner label={t("loading")} /> : undefined}
    />
  );
}

/** The columns; the same for the table and its skeleton. */
function useColumns(): DataTableColumn<WorkspaceSyncRun>[] {
  const t = useSyncText();
  const locale = useLocale();
  const duration = useDuration();
  return useMemo(() => {
    const number = new Intl.NumberFormat(locale);
    return [
      {
        id: "source",
        label: t("columns.source"),
        role: "primary",
        priority: "always",
        cell: (run) => (
          <DataTableName
            title={run.connectionName}
            description={run.connectorName}
          />
        ),
      },
      {
        id: "result",
        label: t("columns.result"),
        role: "status",
        // Its longest chip: the table stacks before a chip is cut.
        minWidth: chipLeastWidth([
          t("results.succeeded"),
          t("results.failed"),
          t("results.running"),
        ]),
        cell: (run) => <SyncRunResultChip run={run} />,
      },
      {
        id: "mode",
        label: t("columns.mode"),
        minWidth: 7,
        // Gives way first; then on the row's line ("Mode: Incremental").
        priority: "low",
        cell: (run) => t(`modes.${run.mode}`),
      },
      {
        id: "started",
        label: t("columns.started"),
        minWidth: RELATIVE_TIME_LEAST_WIDTH,
        // Stacked rows say it in their phoneDetail.
        omittable: true,
        cell: (run) => <RelativeTime value={run.startedAt} locale={locale} />,
      },
      {
        id: "duration",
        label: t("columns.duration"),
        minWidth: 5,
        align: "end",
        omittable: true,
        cell: (run) => duration(run) ?? "—",
      },
      {
        id: "rows",
        label: t("columns.rows"),
        minWidth: 5.25,
        priority: "low",
        align: "end",
        cell: (run) => number.format(run.observationsWritten),
      },
    ];
  }, [t, locale, duration]);
}

export type SyncTableState =
  /** The workspace has no source at all. */
  | { kind: "no-sources"; canCreate: boolean }
  /** Runs, or none; `filtered` says whether a result or source filter is on. */
  | { kind: "runs"; filtered: boolean };

export function SyncRunsTable({
  workspaceId,
  runs,
  filters,
  total,
  pageSize,
  state,
}: {
  workspaceId: string;
  runs: WorkspaceSyncRun[];
  filters: SyncFilters;
  total: number;
  pageSize: number;
  state: SyncTableState;
}) {
  const t = useSyncText();
  const locale = useLocale();
  const columns = useColumns();
  const duration = useDuration();
  const errorParts = useErrorParts();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = (filters.page - 1) * pageSize;
  const empty =
    state.kind === "no-sources" ? (
      <EmptyState
        icon="plug"
        title={t("noSourcesTitle")}
        description={t("noSourcesDescription")}
        action={
          state.canCreate ? (
            <Button icon="plus" asChild>
              <Link href={`/workspaces/${workspaceId}/connections/new`}>
                {t("addSource")}
              </Link>
            </Button>
          ) : undefined
        }
      />
    ) : state.filtered ? (
      <EmptyState
        icon="search"
        title={t("filteredTitle")}
        description={t("filteredDescription")}
        action={
          <Button variant="secondary" asChild>
            <Link
              href={syncHref(workspaceId, {
                ...DEFAULT_SYNC_FILTERS,
                range: filters.range,
              })}
            >
              {t("clearFilters")}
            </Link>
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon="activity"
        title={t("noRunsTitle")}
        description={
          // The longest period has no longer one to suggest.
          filters.range === SYNC_RANGES[SYNC_RANGES.length - 1]
            ? t("noRunsLongestDescription")
            : t("noRunsDescription")
        }
      />
    );
  return (
    <DataTable<WorkspaceSyncRun>
      label={t("tableLabel")}
      columns={columns}
      rows={runs}
      rowKey={(run) => run.id}
      locale={locale}
      rowLink={(run, content) => (
        <Link
          href={`/workspaces/${workspaceId}/connections/${run.connectionId}?tab=sync`}
          prefetch={false}
        >
          {content}
        </Link>
      )}
      // A run's error whole, under its row at every width (#1109).
      rowDetail={(run) => {
        const parts = errorParts(run);
        return parts ? errorContent(parts) : null;
      }}
      phoneDetail={(run) => {
        const took = duration(run);
        return took ? (
          <>
            <RelativeTime value={run.startedAt} locale={locale} />
            {" · "}
            {took}
          </>
        ) : (
          <RelativeTime value={run.startedAt} locale={locale} />
        );
      }}
      empty={empty}
      footer={
        runs.length > 0 ? (
          <Pagination
            label={t("pagesLabel")}
            page={filters.page}
            pageCount={pageCount}
            rangeText={t("range", {
              from: from + 1,
              to: from + runs.length,
              total,
            })}
            previousLabel={t("previous")}
            nextLabel={t("next")}
            pageLabel={(page) => t("page", { page })}
            link={(page, props) => (
              <PageLink
                href={syncHref(workspaceId, { ...filters, page })}
                {...props}
              />
            )}
          />
        ) : undefined
      }
    />
  );
}

/**
 * Sync health while it loads, shaped like the page so nothing jumps
 * when it arrives: the tiles without figures, the toolbar's filters
 * (disabled) and the table's skeleton rows.
 */
export function SyncHealthSkeleton() {
  const t = useSyncText();
  return (
    <>
      <StatTileGroup
        label={t("tilesLabel")}
        phoneLayout="compact"
        aria-busy="true"
      >
        {(["runs", "succeeded", "failed", "running"] as const).map((key) => (
          <StatTile
            key={key}
            label={key === "runs" ? t("tiles.runs") : t(`results.${key}`)}
            value="–"
            description={t("loading")}
          />
        ))}
        <StatTile
          label={t("tiles.sourcesFailing")}
          value="–"
          description={t("tiles.sourcesFailingDescription")}
        />
      </StatTileGroup>
      <Toolbar
        label={t("toolbarLabel")}
        filters={
          <>
            <div className="w-48 max-w-full">
              <Select
                aria-label={t("rangeFilter")}
                value={null}
                placeholder={t("rangeFilter")}
                onValueChange={() => {}}
                options={[]}
                disabled
              />
            </div>
            <div className="w-56 max-w-full">
              <Select
                aria-label={t("sourceFilter")}
                value={null}
                placeholder={t("sourceFilter")}
                onValueChange={() => {}}
                options={[]}
                disabled
              />
            </div>
          </>
        }
        actions={<Spinner label={t("loading")} />}
      />
      <DataTable<WorkspaceSyncRun>
        label={t("tableLabel")}
        columns={useColumns()}
        rows={[]}
        rowKey={(run) => run.id}
        loading
        loadingRows={8}
        empty={null}
      />
    </>
  );
}
