"use client";

import type {
  WorkspaceSyncRun,
  WorkspaceSyncRunsResponse,
} from "@netrics/contracts";
import { localizedProviderFailure } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Pagination } from "@netrics/ui/components/pagination";
import { Select } from "@netrics/ui/components/select";
import { StatTile, StatTileGroup } from "@netrics/ui/components/stat-tile";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";
import { Toolbar } from "@netrics/ui/components/toolbar";
import Link from "next/link";
import { useCallback, useMemo } from "react";

import { RelativeTime } from "@/components/data-area/relative-time";
import { useUrlState } from "@/components/data-area/use-url-state";
import { useLocale, useT } from "@/lib/i18n/client";

import {
  DEFAULT_SYNC_FILTERS,
  syncHref,
  type SyncFilters,
  type SyncResultFilter,
} from "./sync-filters";

/*
 * The Sync health page's client parts (spec "Sync health"): the filter
 * tiles of the last 24 hours, the toolbar with the result and source
 * filters, and the runs table with its pagination. The server page loads
 * the data; everything here turns serialisable rows and catalog text
 * into the library's components. Filters change the URL (useUrlState):
 * a filter change always goes back to the first page.
 */

type Result = Exclude<SyncResultFilter, "all">;

/** What a member sees of a run: a "continued" run succeeded. */
function resultOf(run: Pick<WorkspaceSyncRun, "status">): Result {
  return run.status === "continued" ? "succeeded" : run.status;
}

const TONES: Record<Result, StatusTone> = {
  succeeded: "ok",
  failed: "error",
  running: "neutral",
};

function useSyncText() {
  return useT("sources.syncHealth");
}

/** "12 s", "4 min 5 s", "1 h 20 min"; null while running. */
function useDuration() {
  const t = useSyncText();
  return useCallback(
    (run: WorkspaceSyncRun): string | null => {
      if (!run.finishedAt) return null;
      const total = Math.max(
        0,
        Math.round(
          (Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000,
        ),
      );
      if (total < 60) return t("duration.seconds", { s: total });
      if (total < 3600)
        return t("duration.minutes", {
          m: Math.floor(total / 60),
          s: total % 60,
        });
      return t("duration.hours", {
        h: Math.floor(total / 3600),
        m: Math.floor((total % 3600) / 60),
      });
    },
    [t],
  );
}

/**
 * A failed run's error as one line of text (a truncated cell holds text
 * only): the class in the viewer's language, then the reason the catalog
 * knows or the provider's own words (as on the connection page).
 */
function useErrorText() {
  const t = useT("connections.detail.errorClass");
  const locale = useLocale();
  return useCallback(
    (run: WorkspaceSyncRun): string => {
      if (!run.errorClass) return "";
      const detail =
        run.errorClass !== "rate_limited" && run.errorMessage
          ? run.errorMessage
          : null;
      const reason = detail
        ? (localizedProviderFailure(
            { code: run.errorCode, message: detail },
            locale,
          ) ?? detail)
        : null;
      return reason ? `${t(run.errorClass)}: ${reason}` : t(run.errorClass);
    },
    [t, locale],
  );
}

export type SyncSummary = WorkspaceSyncRunsResponse["summary"];

/**
 * The last 24 hours: Runs (the "All" tile), Succeeded and Failed toggle
 * the result filter, a single choice (the chosen tile again goes back to
 * All); Sources failing only counts. With "Running" chosen in the
 * toolbar no tile is pressed.
 */
export function SyncTiles({
  summary,
  result,
}: {
  summary: SyncSummary;
  result: SyncResultFilter;
}) {
  const t = useSyncText();
  const locale = useLocale();
  const url = useUrlState();
  const number = new Intl.NumberFormat(locale);
  // All pressed again changes nothing: no second history entry.
  const choose = (next: SyncResultFilter) => {
    if (next !== result)
      url.set({ result: next === "all" ? null : next, page: null });
  };
  return (
    <StatTileGroup label={t("tilesLabel")}>
      <StatTile
        label={t("tiles.runs")}
        value={number.format(summary.runs)}
        description={t("tiles.last24Hours")}
        pressed={result === "all"}
        onPressedChange={() => choose("all")}
      />
      <StatTile
        label={t("tiles.succeeded")}
        value={number.format(summary.succeeded)}
        description={t("tiles.last24Hours")}
        tone="ok"
        pressed={result === "succeeded"}
        onPressedChange={(on) => choose(on ? "succeeded" : "all")}
      />
      <StatTile
        label={t("tiles.failed")}
        value={number.format(summary.failed)}
        description={t("tiles.last24Hours")}
        tone="error"
        pressed={result === "failed"}
        onPressedChange={(on) => choose(on ? "failed" : "all")}
      />
      <StatTile
        label={t("tiles.sourcesFailing")}
        value={number.format(summary.failingConnections)}
        description={t("tiles.sourcesFailingDescription")}
        tone={summary.failingConnections > 0 ? "error" : "default"}
      />
    </StatTileGroup>
  );
}

/** The result and source filters, and how many runs match. */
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
              aria-label={t("resultFilter")}
              value={filters.result}
              onValueChange={(value) =>
                url.set({ result: value === "all" ? null : value, page: null })
              }
              options={[
                { value: "all", label: t("allResults") },
                ...(["succeeded", "failed", "running"] as const).map(
                  (value) => ({ value, label: t(`results.${value}`) }),
                ),
              ]}
            />
          </div>
          <div className="w-56 max-w-full">
            <Select
              aria-label={t("sourceFilter")}
              value={filters.source ?? "all"}
              onValueChange={(value) =>
                url.set({ source: value === "all" ? null : value, page: null })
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
    />
  );
}

/** The columns; the same for the table and its skeleton. */
function useColumns(): DataTableColumn<WorkspaceSyncRun>[] {
  const t = useSyncText();
  const locale = useLocale();
  const duration = useDuration();
  const errorText = useErrorText();
  return useMemo(() => {
    const number = new Intl.NumberFormat(locale);
    return [
      {
        id: "source",
        header: t("columns.source"),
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
        header: t("columns.result"),
        role: "status",
        cell: (run) => {
          const result = resultOf(run);
          return (
            <StatusChip tone={TONES[result]}>
              {t(`results.${result}`)}
            </StatusChip>
          );
        },
      },
      {
        id: "mode",
        header: t("columns.mode"),
        // From 1020 px: between the phone and narrow breakpoints the
        // source, result, start and duration fill the frame.
        priority: "low",
        cell: (run) => t(`modes.${run.mode}`),
      },
      {
        id: "started",
        header: t("columns.started"),
        cell: (run) => <RelativeTime value={run.startedAt} locale={locale} />,
      },
      {
        id: "duration",
        header: t("columns.duration"),
        align: "end",
        cell: (run) => duration(run) ?? "—",
      },
      {
        id: "rows",
        header: t("columns.rows"),
        priority: "low",
        align: "end",
        cell: (run) => number.format(run.observationsWritten),
      },
      {
        id: "error",
        header: t("columns.error"),
        priority: "low",
        cell: (run) => errorText(run) || "—",
        truncate: (run) => errorText(run),
      },
    ];
  }, [t, locale, duration, errorText]);
}

export type SyncTableState =
  /** The workspace has no source at all. */
  | { kind: "no-sources"; canCreate: boolean }
  /** Runs, or none yet; `filtered` says whether a filter is on. */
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
            <Link href={syncHref(workspaceId, DEFAULT_SYNC_FILTERS)}>
              {t("clearFilters")}
            </Link>
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon="activity"
        title={t("noRunsTitle")}
        description={t("noRunsDescription")}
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
              <Link
                href={syncHref(workspaceId, { ...filters, page })}
                prefetch={false}
                {...props}
              />
            )}
          />
        ) : undefined
      }
    />
  );
}

/** The table while the page loads: its own rows as a skeleton. */
export function SyncRunsSkeleton() {
  const t = useSyncText();
  return (
    <DataTable<WorkspaceSyncRun>
      label={t("tableLabel")}
      columns={useColumns()}
      rows={[]}
      rowKey={(run) => run.id}
      loading
      loadingRows={8}
      empty={null}
    />
  );
}
