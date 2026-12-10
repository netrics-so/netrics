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
import { Spinner } from "@netrics/ui/components/spinner";
import { StatTile, StatTileGroup } from "@netrics/ui/components/stat-tile";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";
import { Toolbar } from "@netrics/ui/components/toolbar";
import Link from "next/link";
import { useCallback, useMemo, type MouseEvent, type ReactNode } from "react";

import { RelativeTime } from "@/components/data-area/relative-time";
import { useUrlState } from "@/components/data-area/use-url-state";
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

/** What a member sees of a run: a "continued" run succeeded. */
export function resultOf(run: Pick<WorkspaceSyncRun, "status">): Result {
  return run.status === "continued" ? "succeeded" : run.status;
}

export const RESULT_TONES: Record<Result, StatusTone> = {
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

export type ErrorParts = {
  /** The error class in the viewer's language. */
  label: string;
  /** The reason: translated, or the provider's own (English) words. */
  reason: string | null;
  /** The reason is the provider's English text, not a translation. */
  english: boolean;
};

/**
 * A failed run's error: the class in the viewer's language, then the
 * reason the catalog knows or the provider's own words (as on the
 * connection page).
 */
/** Shared with the connection page's recent runs. */
export function useErrorParts() {
  const t = useT("connections.detail.errorClass");
  const locale = useLocale();
  return useCallback(
    (
      run: Pick<WorkspaceSyncRun, "errorClass" | "errorMessage" | "errorCode">,
    ): ErrorParts | null => {
      if (!run.errorClass) return null;
      const detail =
        run.errorClass !== "rate_limited" && run.errorMessage
          ? run.errorMessage
          : null;
      const translated = detail
        ? localizedProviderFailure(
            { code: run.errorCode, message: detail },
            locale,
          )
        : null;
      return {
        label: t(run.errorClass),
        reason: translated ?? detail,
        english: translated === null && detail !== null && locale !== "en",
      };
    },
    [t, locale],
  );
}

export const errorText = (parts: ErrorParts | null) =>
  parts === null
    ? ""
    : parts.reason
      ? `${parts.label}: ${parts.reason}`
      : parts.label;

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
  // All pressed again changes nothing: no second history entry.
  const choose = (next: SyncResultFilter) => {
    if (next !== filters.result)
      url.set({ result: next === "all" ? null : next, page: null });
  };
  return (
    <StatTileGroup label={t("tilesLabel")}>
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
                url.set({
                  range: value === DEFAULT_SYNC_FILTERS.range ? null : value,
                  page: null,
                })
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
      actions={url.pending ? <Spinner label={t("loading")} /> : undefined}
    />
  );
}

/** The columns; the same for the table and its skeleton. */
function useColumns(): DataTableColumn<WorkspaceSyncRun>[] {
  const t = useSyncText();
  const locale = useLocale();
  const duration = useDuration();
  const errorParts = useErrorParts();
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
            <StatusChip tone={RESULT_TONES[result]}>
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
        cell: (run): ReactNode => {
          const parts = errorParts(run);
          if (parts === null) return "—";
          if (!parts.reason) return parts.label;
          // The provider's English words, marked for screen readers.
          return parts.english ? (
            <>
              {parts.label}: <span lang="en">{parts.reason}</span>
            </>
          ) : (
            errorText(parts)
          );
        },
        truncate: (run) => errorText(errorParts(run)),
      },
    ];
  }, [t, locale, duration, errorParts]);
}

export type SyncTableState =
  /** The workspace has no source at all. */
  | { kind: "no-sources"; canCreate: boolean }
  /** Runs, or none; `filtered` says whether a result or source filter is on. */
  | { kind: "runs"; filtered: boolean };

/**
 * A pagination link: a real link (Cmd/Ctrl and middle clicks open it
 * elsewhere), followed in the page's transition, so the current page
 * stays while the next loads.
 */
function PageLink({
  href,
  ...props
}: { href: string } & Record<string, unknown>) {
  const url = useUrlState();
  const page = new URL(href, "http://local").searchParams.get("page");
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
        url.set({ page });
      }}
    />
  );
}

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
      <StatTileGroup label={t("tilesLabel")} aria-busy="true">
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
