"use client";

import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Icon, type IconName } from "@netrics/ui/components/icon";
import { Modal } from "@netrics/ui/components/modal";
import { Pagination } from "@netrics/ui/components/pagination";
import { Select } from "@netrics/ui/components/select";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";
import { Toolbar } from "@netrics/ui/components/toolbar";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import { useLocale, useT } from "@/lib/i18n/client";

/*
 * The table examples of the gallery, working as on a list page: a
 * source list with search, a status filter, client-side sorting, row
 * links (to the page-frame demo) and row menus (Delete asks in a modal),
 * the filtered-empty state with "Clear filters"; a paged list whose page
 * is URL state (?runs=); and the loading and empty states.
 *
 * The links do not prefetch: the page links would load the whole
 * gallery again once per page.
 */

type Status = "healthy" | "delayed" | "failing" | "paused";

const TONES: Record<Status, StatusTone> = {
  healthy: "ok",
  delayed: "warning",
  failing: "error",
  paused: "neutral",
};

/** Problems first when sorted ascending. */
const STATUS_ORDER: Record<Status, number> = {
  failing: 0,
  delayed: 1,
  paused: 2,
  healthy: 3,
};

type SourceKey =
  "billing" | "web" | "crashes" | "support" | "revenue" | "uptime" | "reviews";
type KindKey =
  | "payments"
  | "analytics"
  | "errors"
  | "helpdesk"
  | "warehouse"
  | "http"
  | "reviews"
  | "custom";
type ProjectKey =
  "revenue" | "growth" | "apps" | "support" | "finance" | "infrastructure";

type SampleSource = {
  id: string;
  /** A catalog key, or sample data shown as is (the unbroken name). */
  name: SourceKey | { raw: string };
  kind: KindKey;
  icon: IconName;
  status: Status;
  rows: number | null;
  /** Minutes since the last sync; null: never synced. */
  minutes: number | null;
  project: ProjectKey;
};

/** Sample data, not text: 200 characters without a space. */
const UNBROKEN =
  `nightly_warehouse_export_${"events_by_workspace_and_day_".repeat(7)}`.slice(
    0,
    200,
  );

const SOURCES: SampleSource[] = [
  {
    id: "billing",
    name: "billing",
    kind: "payments",
    icon: "database",
    status: "healthy",
    rows: 128430,
    minutes: 4,
    project: "revenue",
  },
  {
    id: "web",
    name: "web",
    kind: "analytics",
    icon: "activity",
    status: "healthy",
    rows: 2304118,
    minutes: 12,
    project: "growth",
  },
  {
    id: "crashes",
    name: "crashes",
    kind: "errors",
    icon: "warning",
    status: "delayed",
    rows: 18922,
    minutes: 135,
    project: "apps",
  },
  {
    id: "support",
    name: "support",
    kind: "helpdesk",
    icon: "inbox",
    status: "failing",
    rows: null,
    minutes: null,
    project: "support",
  },
  {
    id: "revenue",
    name: "revenue",
    kind: "custom",
    icon: "api",
    status: "healthy",
    rows: 5310,
    minutes: 47,
    project: "finance",
  },
  {
    id: "warehouse",
    name: { raw: UNBROKEN },
    kind: "warehouse",
    icon: "table",
    status: "paused",
    rows: 914207,
    minutes: 4320,
    project: "growth",
  },
  {
    id: "uptime",
    name: "uptime",
    kind: "http",
    icon: "screen",
    status: "healthy",
    rows: 3120,
    minutes: 1,
    project: "infrastructure",
  },
  {
    id: "reviews",
    name: "reviews",
    kind: "reviews",
    icon: "goal",
    status: "delayed",
    rows: 742,
    minutes: 1500,
    project: "apps",
  },
];

function useSourceText() {
  const t = useT("gallery.tables");
  const locale = useLocale();
  return useMemo(() => {
    const number = new Intl.NumberFormat(locale);
    const name = (source: SampleSource) =>
      typeof source.name === "string"
        ? t(`sources.${source.name}`)
        : source.name.raw;
    const ago = (minutes: number | null) =>
      minutes === null
        ? t("never")
        : minutes < 60
          ? t("minutesAgo", { count: minutes })
          : minutes < 1440
            ? t("hoursAgo", { count: Math.floor(minutes / 60) })
            : t("daysAgo", { count: Math.floor(minutes / 1440) });
    const rows = (value: number | null) =>
      value === null ? t("noRows") : number.format(value);
    return { t, locale, name, ago, rows };
  }, [t, locale]);
}

/** The source list: toolbar, sortable table, row links and menus. */
export function SourcesTable() {
  const { t, locale, name, ago, rows } = useSourceText();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [deleting, setDeleting] = useState<SampleSource | null>(null);
  // The name stays while the modal closes.
  const [shown, setShown] = useState<SampleSource | null>(null);

  const columns = useMemo<DataTableColumn<SampleSource>[]>(
    () => [
      {
        id: "name",
        header: t("name"),
        role: "primary",
        priority: "always",
        cell: (source) => (
          <DataTableName
            icon={<Icon name={source.icon} size={16} />}
            title={name(source)}
            description={t(`kinds.${source.kind}`)}
          />
        ),
        sortValue: name,
      },
      {
        id: "status",
        header: t("status"),
        role: "status",
        cell: (source) => (
          <StatusChip tone={TONES[source.status]}>
            {t(source.status)}
          </StatusChip>
        ),
        sortValue: (source) => STATUS_ORDER[source.status],
      },
      {
        id: "rows",
        header: t("rows"),
        align: "end",
        cell: (source) => rows(source.rows),
        sortValue: (source) => source.rows,
      },
      {
        id: "sync",
        header: t("lastSync"),
        priority: "low",
        cell: (source) => ago(source.minutes),
        sortValue: (source) => source.minutes,
      },
      {
        id: "project",
        header: t("project"),
        priority: "low",
        cell: (source) => t(`projects.${source.project}`),
        truncate: (source) => t(`projects.${source.project}`),
        sortValue: (source) => t(`projects.${source.project}`),
      },
    ],
    [t, name, rows, ago],
  );

  const needle = query.trim().toLocaleLowerCase(locale);
  const visible = SOURCES.filter(
    (source) =>
      (status === "all" || source.status === status) &&
      (!needle ||
        [
          name(source),
          t(`projects.${source.project}`),
          t(`kinds.${source.kind}`),
        ]
          .join(" ")
          .toLocaleLowerCase(locale)
          .includes(needle)),
  );
  const clear = () => {
    setQuery("");
    setStatus("all");
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Toolbar
        label={t("toolbarLabel")}
        search={{
          value: query,
          onValueChange: setQuery,
          label: t("search"),
          placeholder: t("searchPlaceholder"),
          clearLabel: t("clearSearch"),
        }}
        filters={
          <div className="w-52 max-w-full">
            <Select
              aria-label={t("statusFilter")}
              value={status}
              onValueChange={setStatus}
              options={[
                { value: "all", label: t("allStatuses") },
                ...(["healthy", "delayed", "failing", "paused"] as const).map(
                  (value) => ({ value, label: t(value) }),
                ),
              ]}
            />
          </div>
        }
        count={t("count", { shown: visible.length, total: SOURCES.length })}
      />
      <DataTable<SampleSource>
        label={t("label")}
        data-testid="gallery-table-sources"
        columns={columns}
        rows={visible}
        rowKey={(source) => source.id}
        locale={locale}
        rowLink={(source, content) => (
          <Link
            href={`/gallery/page-frame?source=${source.id}`}
            prefetch={false}
          >
            {content}
          </Link>
        )}
        rowMenuLabel={(source) => t("menuLabel", { name: name(source) })}
        rowMenu={(source) => (
          <>
            <DropdownMenuItem icon="pencil">{t("edit")}</DropdownMenuItem>
            <DropdownMenuItem icon="refresh">{t("syncNow")}</DropdownMenuItem>
            <DropdownMenuItem
              icon="external-link"
              render={<Link href="/gallery/page-frame" prefetch={false} />}
            >
              {t("dashboards")}
            </DropdownMenuItem>
            <DropdownMenuItem
              icon="folder"
              disabled
              disabledReason={t("moveReason")}
            >
              {t("move")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              icon="trash"
              tone="danger"
              onClick={() => {
                setShown(source);
                setDeleting(source);
              }}
            >
              {t("delete")}
            </DropdownMenuItem>
          </>
        )}
        phoneDetail={(source) =>
          source.rows === null
            ? ago(source.minutes)
            : t("detail", {
                rows: rows(source.rows),
                time: ago(source.minutes),
              })
        }
        empty={
          <EmptyState
            icon="search"
            title={t("filteredTitle")}
            description={t("filteredDescription")}
            action={
              <Button variant="secondary" onClick={clear}>
                {t("clearFilters")}
              </Button>
            }
          />
        }
      />
      <Modal
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        tone="danger"
        icon="trash"
        title={t("deleteTitle", { name: shown ? name(shown) : "" })}
        description={t("deleteDescription")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t("cancel")}
            </Button>
            <Button variant="danger" onClick={() => setDeleting(null)}>
              {t("confirmDelete")}
            </Button>
          </>
        }
      />
    </div>
  );
}

const RUNS_PER_PAGE = 5;
const RUN_COUNT = 43;

type Run = { id: number; source: SampleSource; ok: boolean; seconds: number };

const RUNS: Run[] = Array.from({ length: RUN_COUNT }, (_, index) => ({
  id: index + 1,
  source: SOURCES[index % SOURCES.length]!,
  ok: index % 6 !== 2,
  seconds: 3 + ((index * 7) % 40),
}));

/** A paged list: the page is URL state (?runs=), clamped by Pagination. */
export function PagedRuns() {
  const { t, locale, name, ago } = useSourceText();
  const params = useSearchParams();
  const pageCount = Math.ceil(RUN_COUNT / RUNS_PER_PAGE);
  const page = Math.min(
    pageCount,
    Math.max(1, Math.floor(Number(params.get("runs"))) || 1),
  );
  const from = (page - 1) * RUNS_PER_PAGE;
  const shown = RUNS.slice(from, from + RUNS_PER_PAGE);
  const href = (target: number) => {
    const next = new URLSearchParams(params);
    next.set("runs", String(target));
    return `?${next.toString()}`;
  };
  const columns: DataTableColumn<Run>[] = [
    {
      id: "source",
      header: t("source"),
      role: "primary",
      cell: (run) => <DataTableName title={name(run.source)} />,
    },
    {
      id: "result",
      header: t("result"),
      role: "status",
      cell: (run) => (
        <StatusChip tone={run.ok ? "ok" : "error"}>
          {t(run.ok ? "succeeded" : "failed")}
        </StatusChip>
      ),
    },
    {
      id: "duration",
      header: t("duration"),
      align: "end",
      cell: (run) => t("seconds", { count: run.seconds }),
    },
    {
      id: "started",
      header: t("started"),
      cell: (run) => ago(run.id * 9),
    },
  ];
  return (
    <DataTable<Run>
      label={t("runsLabel")}
      data-testid="gallery-table-runs"
      columns={columns}
      rows={shown}
      rowKey={(run) => String(run.id)}
      locale={locale}
      phoneDetail={(run) => ago(run.id * 9)}
      empty={null}
      footer={
        <Pagination
          label={t("pagesLabel")}
          page={page}
          pageCount={pageCount}
          rangeText={t("range", {
            from: from + 1,
            to: from + shown.length,
            total: RUN_COUNT,
          })}
          previousLabel={t("previous")}
          nextLabel={t("next")}
          pageLabel={(target) => t("page", { page: target })}
          link={(target, props) => (
            <Link
              href={href(target)}
              scroll={false}
              prefetch={false}
              {...props}
            />
          )}
        />
      }
    />
  );
}

/** Three columns, for the narrow loading and empty examples. */
function useStateColumns(): DataTableColumn<SampleSource>[] {
  const { t, name, rows } = useSourceText();
  return [
    {
      id: "name",
      header: t("name"),
      role: "primary",
      cell: (source) => <DataTableName title={name(source)} />,
    },
    {
      id: "status",
      header: t("status"),
      role: "status",
      cell: (source) => (
        <StatusChip tone={TONES[source.status]}>{t(source.status)}</StatusChip>
      ),
    },
    {
      id: "rows",
      header: t("rows"),
      align: "end",
      cell: (source) => rows(source.rows),
    },
  ];
}

export function LoadingTable() {
  const t = useT("gallery.tables");
  return (
    <DataTable<SampleSource>
      label={t("loadingLabel")}
      data-testid="gallery-table-loading"
      columns={useStateColumns()}
      rows={[]}
      rowKey={(source) => source.id}
      loading
      loadingRows={3}
      empty={null}
    />
  );
}

export function EmptyTable() {
  const t = useT("gallery.tables");
  return (
    <DataTable<SampleSource>
      label={t("emptyLabel")}
      columns={useStateColumns()}
      rows={[]}
      rowKey={(source) => source.id}
      empty={
        <EmptyState
          icon="plug"
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          action={<Button icon="plus">{t("addSource")}</Button>}
        />
      }
    />
  );
}
