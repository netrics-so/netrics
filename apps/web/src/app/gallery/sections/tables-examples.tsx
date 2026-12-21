"use client";

import { Button } from "@netrics/ui/components/button";
import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableActionColumn,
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
import { useMemo, useState, type ReactNode } from "react";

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
  /** A neutral chip after the name (DataTableName `badges`). */
  preview?: true;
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
    preview: true,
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
        label: t("name"),
        role: "primary",
        priority: "always",
        cell: (source) => (
          <DataTableName
            icon={<Icon name={source.icon} size={16} />}
            title={name(source)}
            {...(source.preview
              ? {
                  badges: (
                    <StatusChip tone="neutral">{t("previewBadge")}</StatusChip>
                  ),
                }
              : {})}
            description={t(`kinds.${source.kind}`)}
          />
        ),
        sortValue: name,
      },
      {
        id: "status",
        label: t("status"),
        role: "status",
        minWidth: chipLeastWidth(
          (["healthy", "delayed", "failing", "paused"] as const).map((key) =>
            t(key),
          ),
        ),
        cell: (source) => (
          <StatusChip tone={TONES[source.status]}>
            {t(source.status)}
          </StatusChip>
        ),
        sortValue: (source) => STATUS_ORDER[source.status],
      },
      {
        id: "rows",
        label: t("rows"),
        align: "end",
        cell: (source) => rows(source.rows),
        sortValue: (source) => source.rows,
      },
      {
        id: "sync",
        label: t("lastSync"),
        priority: "low",
        cell: (source) => ago(source.minutes),
        sortValue: (source) => source.minutes,
      },
      {
        id: "project",
        label: t("project"),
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
        sortByLabels={{
          label: t("sortBy.label"),
          ascending: t("sortBy.ascending"),
          descending: t("sortBy.descending"),
        }}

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
      label: t("source"),
      role: "primary",
      cell: (run) => <DataTableName title={name(run.source)} />,
    },
    {
      id: "result",
      label: t("result"),
      role: "status",
      minWidth: chipLeastWidth([t("succeeded"), t("failed")]),
      cell: (run) => (
        <StatusChip tone={run.ok ? "ok" : "error"}>
          {t(run.ok ? "succeeded" : "failed")}
        </StatusChip>
      ),
    },
    {
      id: "duration",
      label: t("duration"),
      align: "end",
      cell: (run) => t("seconds", { count: run.seconds }),
    },
    {
      id: "started",
      label: t("started"),
      // Stacked rows say it in their phoneDetail.
      omittable: true,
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

type ErrorClass = "auth" | "transient" | "contract";

type ErrorRun = {
  id: string;
  source: SampleSource;
  ok: boolean;
  /** Minutes since it started. */
  minutes: number;
  seconds: number;
  rows: number;
  /** The provider's own words (sample data, English as providers send it). */
  error: { kind: ErrorClass; reason: string } | null;
};

const source = (id: string) => SOURCES.find((entry) => entry.id === id)!;

/** Sample data, not text: a provider's long answer, in English. */
const LONG_REASON =
  "The provider answered 401 Unauthorized: the access token for this account expired and could not be refreshed, because an administrator revoked the refresh token in the provider's security settings. Reconnect the source to grant access again.";

const ERROR_RUNS: ErrorRun[] = [
  {
    id: "r1",
    source: source("billing"),
    ok: false,
    minutes: 3,
    seconds: 4,
    rows: 0,
    error: { kind: "auth", reason: LONG_REASON },
  },
  {
    id: "r2",
    source: source("web"),
    ok: true,
    minutes: 18,
    seconds: 42,
    rows: 128430,
    error: null,
  },
  {
    id: "r3",
    source: source("revenue"),
    ok: false,
    minutes: 75,
    seconds: 31,
    rows: 2304,
    error: {
      kind: "transient",
      reason: "Upstream timed out after 30 s (502 Bad Gateway)",
    },
  },
  {
    id: "r4",
    source: source("uptime"),
    ok: true,
    minutes: 1500,
    seconds: 2,
    rows: 12,
    error: null,
  },
];

/** The runs' columns without an error column. */
function useRunColumns(): DataTableColumn<ErrorRun>[] {
  const { t, locale, name, ago } = useSourceText();
  return useMemo(() => {
    const number = new Intl.NumberFormat(locale);
    return [
      {
        id: "source",
        label: t("source"),
        role: "primary",
        priority: "always",
        cell: (run) => (
          <DataTableName
            icon={<Icon name={run.source.icon} size={16} />}
            title={name(run.source)}
            description={t(`kinds.${run.source.kind}`)}
          />
        ),
      },
      {
        id: "result",
        label: t("result"),
        role: "status",
        minWidth: chipLeastWidth([t("succeeded"), t("failed")]),
        cell: (run) => (
          <StatusChip tone={run.ok ? "ok" : "error"}>
            {t(run.ok ? "succeeded" : "failed")}
          </StatusChip>
        ),
      },
      {
        id: "started",
        label: t("started"),
        cell: (run) => ago(run.minutes),
      },
      {
        id: "duration",
        label: t("duration"),
        align: "end",
        cell: (run) => t("seconds", { count: run.seconds }),
      },
      {
        id: "rows",
        label: t("rowsWritten"),
        align: "end",
        cell: (run) => number.format(run.rows),
      },
    ];
  }, [t, locale, name, ago]);
}

/** A run's error: the class in the viewer's language, the provider's words in English. */
function useErrorText() {
  const t = useT("gallery.tables");
  return useMemo(
    () => ({
      text: (run: ErrorRun) =>
        run.error
          ? `${t(`errorClasses.${run.error.kind}`)}: ${run.error.reason}`
          : t("noError"),
      content: (run: ErrorRun) =>
        run.error ? (
          <>
            {t(`errorClasses.${run.error.kind}`)}:{" "}
            <span lang="en">{run.error.reason}</span>
          </>
        ) : (
          t("noError")
        ),
    }),
    [t],
  );
}

/**
 * Column widths (#1109) with the defaults only: one very long error
 * beside short columns. The name keeps its share, the status, time,
 * duration and figures are as wide as their values (two-word headers on
 * one line), and the error column takes the rest and is cut.
 */
export function ErrorRuns() {
  const t = useT("gallery.tables");
  const { locale } = useSourceText();
  const error = useErrorText();
  const columns: DataTableColumn<ErrorRun>[] = [
    ...useRunColumns(),
    {
      id: "error",
      label: t("error"),
      cell: error.content,
      truncate: error.text,
    },
  ];
  return (
    <DataTable<ErrorRun>
      label={t("widthsLabel")}
      data-testid="gallery-table-widths"
      columns={columns}
      rows={ERROR_RUNS}
      rowKey={(run) => run.id}
      locale={locale}
      rowLink={(run, content) => (
        <Link
          href={`/gallery/page-frame?source=${run.source.id}`}
          prefetch={false}
        >
          {content}
        </Link>
      )}
      empty={null}
    />
  );
}

/**
 * rowDetail: a failed run's whole error as a line under its row,
 * across the columns, wrapping at every width; the provider's words
 * marked as English.
 */
export function DescribedRuns() {
  const t = useT("gallery.tables");
  const { locale } = useSourceText();
  const error = useErrorText();
  return (
    <DataTable<ErrorRun>
      label={t("describedLabel")}
      data-testid="gallery-table-described"
      columns={useRunColumns()}
      rows={ERROR_RUNS}
      rowKey={(run) => run.id}
      locale={locale}
      rowLink={(run, content) => (
        <Link
          href={`/gallery/page-frame?source=${run.source.id}`}
          prefetch={false}
        >
          {content}
        </Link>
      )}
      rowDetail={(run) => (run.error ? error.content(run) : null)}
      empty={null}
    />
  );
}

/**
 * The runs of one source, newest first, as a connection page lists them
 * (#1109): the first column is a time, so it is sized to its values
 * (width "content") and the error, the free text, takes the spare width
 * instead of the time.
 */
export function TimedRuns() {
  const t = useT("gallery.tables");
  const { locale, ago } = useSourceText();
  const error = useErrorText();
  const number = new Intl.NumberFormat(locale);
  const columns: DataTableColumn<ErrorRun>[] = [
    {
      id: "started",
      label: t("started"),
      role: "primary",
      width: "content",
      cell: (run) => ago(run.minutes),
    },
    {
      id: "result",
      label: t("result"),
      role: "status",
      minWidth: chipLeastWidth([t("succeeded"), t("failed")]),
      cell: (run) => (
        <StatusChip tone={run.ok ? "ok" : "error"}>
          {t(run.ok ? "succeeded" : "failed")}
        </StatusChip>
      ),
    },
    {
      id: "mode",
      label: t("mode"),
      cell: (run) =>
        t(`modes.${run.minutes > 1000 ? "backfill" : "incremental"}`),
    },
    {
      id: "rows",
      label: t("rowsWritten"),
      align: "end",
      cell: (run) => number.format(run.rows),
    },
    {
      id: "error",
      label: t("error"),
      cell: error.content,
      truncate: error.text,
    },
  ];
  return (
    <DataTable<ErrorRun>
      label={t("timedLabel")}
      data-testid="gallery-table-timed"
      columns={columns}
      rows={ERROR_RUNS}
      rowKey={(run) => run.id}
      locale={locale}
      empty={null}
    />
  );
}

type ChipRow = {
  id: string;
  name: "chipsShortName" | "chipsLongName";
  chip: "chipsSignInFailed" | "chipsReauthorize";
};

const CHIP_ROWS: ChipRow[] = [
  { id: "short", name: "chipsShortName", chip: "chipsSignInFailed" },
  { id: "long", name: "chipsLongName", chip: "chipsReauthorize" },
];

/**
 * A short name and a long name, each beside a long status chip, with a
 * second line and a row menu (#1160): on a phone the stacked row gives
 * the name its content's width first, the chip keeps its longest word
 * and wraps at a word, and the name and its second line wrap instead of
 * being cut.
 */
export function ChipNames() {
  const t = useT("gallery.tables");
  const { locale } = useSourceText();
  const columns: DataTableColumn<ChipRow>[] = [
    {
      id: "name",
      label: t("name"),
      role: "primary",
      cell: (row) => (
        <DataTableName
          icon={<Icon name="api" size={16} />}
          title={t(row.name)}
          description={t("chipsUpdate")}
        />
      ),
    },
    {
      id: "status",
      label: t("status"),
      role: "status",
      minWidth: chipLeastWidth([t("chipsSignInFailed"), t("chipsReauthorize")]),
      cell: (row) => <StatusChip tone="error">{t(row.chip)}</StatusChip>,
    },
  ];
  return (
    <DataTable<ChipRow>
      label={t("chipsLabel")}
      data-testid="gallery-table-chips"
      columns={columns}
      rows={CHIP_ROWS}
      rowKey={(row) => row.id}
      rowLink={(row, content) => (
        <Link href={`/gallery/page-frame?shop=${row.id}`} prefetch={false}>
          {content}
        </Link>
      )}
      rowMenuLabel={(row) => t("menuLabel", { name: t(row.name) })}
      rowMenu={() => (
        <DropdownMenuItem icon="pencil">{t("edit")}</DropdownMenuItem>
      )}
      locale={locale}
      empty={null}
    />
  );
}

type Invite = {
  id: string;
  email: string;
  role: "owner" | "admin" | "editor";
  days: number;
};

/** Sample addresses under example.org; the owner's may not be revoked. */
const INVITES: Invite[] = [
  { id: "ada", email: "ada@example.org", role: "editor", days: 6 },
  { id: "grace", email: "grace@example.org", role: "admin", days: 2 },
  { id: "linus", email: "linus@example.org", role: "owner", days: 5 },
];

/**
 * A row action alone (#1307): Revoke on each open invitation, the
 * owner's disabled with its reason; no row link, no menu. Revoke asks
 * in a modal, as the Team page does.
 */
export function ActionInvites() {
  const t = useT("gallery.tables");
  const [revoking, setRevoking] = useState<Invite | null>(null);
  const [shown, setShown] = useState<Invite | null>(null);
  const columns: (DataTableColumn<Invite> | DataTableActionColumn<Invite>)[] = [
    {
      id: "email",
      label: t("actionEmail"),
      role: "primary",
      cell: (invite) => <DataTableName title={invite.email} />,
    },
    {
      id: "role",
      label: t("actionRole"),
      cell: (invite) => t(`actionRoles.${invite.role}`),
    },
    {
      id: "expires",
      label: t("actionExpires"),
      priority: "low",
      cell: (invite) => t("actionExpiresIn", { days: invite.days }),
    },
    {
      kind: "action",
      id: "revoke",
      label: t("actionColumn"),
      rowAction: (invite) => ({
        label: t("actionRevoke"),
        tone: "danger",
        ...(invite.role === "owner"
          ? { disabled: true, disabledReason: t("actionOwnerReason") }
          : {
              onClick: () => {
                setShown(invite);
                setRevoking(invite);
              },
            }),
      }),
    },
  ];
  return (
    <>
      <DataTable<Invite>
        label={t("actionInvitesLabel")}
        data-testid="gallery-table-action"
        columns={columns}
        rows={INVITES}
        rowKey={(invite) => invite.id}
        empty={null}
      />
      <Modal
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        tone="danger"
        icon="trash"
        title={t("actionRevokeTitle", { email: shown?.email ?? "" })}
        description={t("actionRevokeDescription")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRevoking(null)}>
              {t("cancel")}
            </Button>
            <Button variant="danger" onClick={() => setRevoking(null)}>
              {t("actionRevoke")}
            </Button>
          </>
        }
      />
    </>
  );
}

type ArchivedProject = { id: "spring" | "legacy" };

const ARCHIVED: ArchivedProject[] = [{ id: "spring" }, { id: "legacy" }];

/**
 * A row action beside the row menu, in a box of a phone's width
 * (#1307): the rows stack at every size, Unarchive at the end of each
 * row's second line, under the menu; the row is a link.
 */
export function ActionProjects() {
  const t = useT("gallery.tables");
  const [unarchiving, setUnarchiving] = useState<ArchivedProject | null>(null);
  const [shown, setShown] = useState<ArchivedProject | null>(null);
  const name = (project: ArchivedProject) =>
    t(`actionProjectNames.${project.id}`);
  const contents = (project: ArchivedProject) =>
    project.id === "spring"
      ? t("actionContentsSpring")
      : t("actionContentsLegacy");
  const columns: (
    DataTableColumn<ArchivedProject> | DataTableActionColumn<ArchivedProject>
  )[] = [
    {
      id: "name",
      label: t("actionProject"),
      role: "primary",
      cell: (project) => (
        <DataTableName
          icon={<Icon name="folder" size={16} />}
          title={name(project)}
        />
      ),
    },
    {
      id: "contents",
      label: t("actionContents"),
      omittable: true,
      cell: contents,
    },
    {
      kind: "action",
      id: "unarchive",
      label: t("actionColumn"),
      rowAction: (project) => ({
        label: t("actionUnarchive"),
        onClick: () => {
          setShown(project);
          setUnarchiving(project);
        },
      }),
    },
  ];
  return (
    <div className="max-w-96 min-w-0">
      <DataTable<ArchivedProject>
        label={t("actionProjectsLabel")}
        data-testid="gallery-table-action-menu"
        columns={columns}
        rows={ARCHIVED}
        rowKey={(project) => project.id}
        rowLink={(project, content) => (
          <Link
            href={`/gallery/page-frame?project=${project.id}`}
            prefetch={false}
          >
            {content}
          </Link>
        )}
        rowMenuLabel={(project) => t("menuLabel", { name: name(project) })}
        rowMenu={() => (
          <DropdownMenuItem icon="pencil">{t("edit")}</DropdownMenuItem>
        )}
        phoneDetail={contents}
        empty={null}
      />
      <Modal
        open={unarchiving !== null}
        onOpenChange={(open) => {
          if (!open) setUnarchiving(null);
        }}
        title={t("actionUnarchiveTitle", { name: shown ? name(shown) : "" })}
        description={t("actionUnarchiveDescription")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setUnarchiving(null)}>
              {t("cancel")}
            </Button>
            <Button onClick={() => setUnarchiving(null)}>
              {t("actionUnarchive")}
            </Button>
          </>
        }
      />
    </div>
  );
}

/** Three columns, for the narrow loading and empty examples. */
function useStateColumns(): DataTableColumn<SampleSource>[] {
  const { t, name, rows } = useSourceText();
  return [
    {
      id: "name",
      label: t("name"),
      role: "primary",
      cell: (source) => <DataTableName title={name(source)} />,
    },
    {
      id: "status",
      label: t("status"),
      role: "status",
      minWidth: chipLeastWidth(
        (["healthy", "delayed", "failing", "paused"] as const).map((key) =>
          t(key),
        ),
      ),
      cell: (source) => (
        <StatusChip tone={TONES[source.status]}>{t(source.status)}</StatusChip>
      ),
    },
    {
      id: "rows",
      label: t("rows"),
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

type GridRow = {
  id: string;
  day: string;
  country: string;
  campaign: string;
  units: number;
  revenue: string | null;
  channel: string;
  note: string | null;
};

/** Twelve rows, a 200-character campaign without spaces in the second. */
const GRID_ROWS: GridRow[] = Array.from({ length: 12 }, (_, index) => ({
  id: String(index),
  day: `2026-03-${String(index + 1).padStart(2, "0")}`,
  country: ["DE", "AT", "CH"][index % 3]!,
  campaign: index === 1 ? "x".repeat(200) : `Spring ${index + 1}`,
  units: 12 + index * 7,
  revenue: index % 5 === 4 ? null : (index * 125.5).toFixed(2),
  channel: index % 2 ? "Search" : "Social",
  note: index % 3 ? null : "Checked",
}));

/**
 * overflow="scroll": an editor's preview grid in a box of a fixed height
 * (as a pane is): every column keeps its least width, the region scrolls
 * both ways with the header held, a null is set apart in words and
 * italics. A tab stop only while something overflows.
 */
export function ScrollGrid() {
  const t = useT("gallery.tables");
  const empty = <span className="text-ink-muted italic">{t("gridEmpty")}</span>;
  const text = (column: keyof GridRow, label: string, description: string) =>
    ({
      id: column,
      label,
      description,
      priority: "always",
      truncate: (row: GridRow) => String(row[column] ?? t("gridEmpty")),
      cell: (row: GridRow) =>
        row[column] === null ? empty : String(row[column]),
    }) satisfies DataTableColumn<GridRow>;
  const columns: DataTableColumn<GridRow>[] = [
    { ...text("day", t("gridDay"), t("gridDate")), role: "primary" },
    text("country", t("gridCountry"), t("gridText")),
    text("campaign", t("gridCampaign"), t("gridText")),
    { ...text("units", t("gridUnits"), t("gridInteger")), align: "end" },
    { ...text("revenue", t("gridRevenue"), t("gridDecimal")), align: "end" },
    text("channel", t("gridChannel"), t("gridText")),
    text("note", t("gridNote"), t("gridText")),
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <GridTable columns={columns} rows={GRID_ROWS} />
      <GridTable
        columns={columns}
        rows={[]}
        empty={<EmptyState icon="table" title={t("gridNoRows")} />}
      />
    </div>
  );
}

/**
 * The grid of an editor's preview: one with rows (sideways and down in
 * its box), and with `empty`, one of no rows whose empty state stays in
 * the visible part of the box however wide the columns.
 */
function GridTable({
  columns,
  rows,
  empty = null,
}: {
  columns: DataTableColumn<GridRow>[];
  rows: GridRow[];
  empty?: ReactNode;
}) {
  const t = useT("gallery.tables");
  return (
    <div
      className={rows.length ? "h-72 min-w-0" : "h-56 min-w-0"}
      data-testid={
        rows.length ? "gallery-table-grid" : "gallery-table-grid-empty"
      }
    >
      <DataTable<GridRow>
        label={rows.length ? t("gridLabel") : t("gridEmptyLabel")}
        overflow="scroll"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        empty={empty}
      />
    </div>
  );
}
