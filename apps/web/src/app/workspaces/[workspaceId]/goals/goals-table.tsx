"use client";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";
import {
  CURRENCY_DIMENSION,
  RESOURCE_DIMENSION,
  dimensionValueLabel,
  periodLabel,
  type Locale,
} from "@netrics/domain";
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
import { ProgressBar } from "@netrics/ui/components/progress-bar";
import { Spinner } from "@netrics/ui/components/spinner";
import {
  StatTile,
  StatTileGroup,
  type StatTileTone,
} from "@netrics/ui/components/stat-tile";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";
import { Toolbar } from "@netrics/ui/components/toolbar";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { ShallowLink } from "@/components/page/shallow-link";
import { useFlyoutParam } from "@/components/page/use-flyout-param";
import { useListQuery } from "@/components/page/use-list-query";
import { useUrlState } from "@/components/page/use-url-state";
import type { StudioCurrency } from "@/components/studio-editor/widget-panel";
import { apiErrorMessage, deleteGoal } from "@/lib/api";
import {
  formatGoalNumber,
  goalMetrics,
  goalNumbers,
  progressPercent,
  targetUnit,
} from "@/lib/goals";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { dimensionLabel, findMetric } from "@/lib/studio-inspector";

import {
  filterGoals,
  GOAL_SHOWS,
  goalCounts,
  goalQueryParams,
  goalState,
  parseGoalQuery,
  type GoalShow,
  type GoalState,
} from "./goal-filters";
import { GoalFlyout } from "./goal-flyout";

/*
 * The Goals page's client parts (spec "Goals", the list page): the
 * header with "New goal", the filter tiles, the toolbar with the search,
 * the goals table and the goal flyout. The server page loads the goals
 * with their progress, the workspace's metrics and what the role may do;
 * the list is whole, so tiles, search and sort run here and count the
 * same rows (a pressed tile's figure is the table's total).
 *
 * URL state: the tile and the search (`?show=&q=`, useListQuery: written
 * in place, replacing), the flyout (`?goal=new|<id>`, useFlyoutParam: a
 * pushed entry, so Back closes it and a reload keeps it). An id that is
 * no longer a goal, or `new` for a role that may not create, opens
 * nothing and is told once. Sorting is the table's own (by name, as the
 * server sends them; the Progress header sorts by progress).
 */

/** What the role may do, and why not; reasons are null when it may. */
export type GoalPermissions = {
  create: boolean;
  edit: boolean;
  remove: boolean;
  /** Why "New goal" is disabled (role, or no metric a goal can follow). */
  createReason: string | null;
  removeReason: string | null;
};

const TILE_TONES: Record<GoalShow, StatTileTone> = {
  all: "default",
  reached: "ok",
  running: "default",
  nodata: "warning",
};

const STATUS_TONES: Record<GoalState, StatusTone> = {
  reached: "ok",
  running: "neutral",
  nodata: "warning",
  unavailable: "warning",
};

/** A goal as a row shows it, worded once per render of the list. */
type GoalRow = {
  goal: Goal;
  state: GoalState;
  /** Metric · app or site · source. */
  line: string;
  period: string;
  /** Progress as a share (unclipped), null without data. */
  progress: number | null;
  /** "83 %", or null without data. */
  percent: string | null;
  /** "8,300 of 10,000", with "≈ " before an approximate value. */
  value: string;
  approximate: boolean;
  status: string;
};

function useListText() {
  return useT("goals.list");
}

/** "83 %" in the reader's language, rounded down (never 100 % early). */
function percentText(progress: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(progressPercent(progress) / 100);
}

function rowOf(
  goal: Goal,
  metric: WorkspaceMetric | undefined,
  timeZone: string,
  locale: Locale,
  t: WebTranslator<"goals.list">,
): GoalRow {
  const current = goal.current;
  const state = goalState(goal);
  const unit = targetUnit(
    metric?.unit ?? "",
    current?.currency
      ? { dimensions: { currency: current.currency }, displayCurrency: null }
      : goal,
  );
  const numbers = goalNumbers(goal, metric?.unit ?? "", locale);
  const approximate = current?.approximate === true;
  const progress =
    state === "reached" || state === "running"
      ? (current?.progress ?? null)
      : null;
  let status: string;
  switch (state) {
    case "unavailable":
      status = t("status.unavailable");
      break;
    case "nodata":
      status = t("status.noData");
      break;
    case "reached":
      // Daily metrics count by reporting date; others in the workspace zone.
      status =
        current?.reachedAt && goal.period !== "today"
          ? t("status.reachedOn", {
              date: new Intl.DateTimeFormat(locale, {
                day: "numeric",
                month: "short",
                timeZone: metric?.granularity === "day" ? "UTC" : timeZone,
              }).format(new Date(current.reachedAt)),
            })
          : t("status.reached");
      break;
    case "running":
      status = t("status.toGo", {
        amount: formatGoalNumber(
          goal.target - (current?.value ?? 0),
          unit,
          locale,
        ),
      });
  }
  return {
    goal,
    state,
    // Metric · app or site · its filters · source: two goals on one
    // metric for two countries read apart.
    line: [
      metric?.name ?? goal.metricKey,
      goal.resourceName ?? goal.allResourcesName,
      ...Object.entries(goal.dimensions)
        .filter(
          ([dimension]) =>
            dimension !== RESOURCE_DIMENSION &&
            dimension !== CURRENCY_DIMENSION,
        )
        .map(([dimension, value]) =>
          t("filterInLine", {
            name:
              metric?.dimensionNames?.[dimension] ?? dimensionLabel(dimension),
            // As the flyout's value list labels it ("DE" → "Germany"):
            // the breakdown's own words, the code when it has none.
            value: dimensionValueLabel(dimension, value, null, locale),
          }),
        ),
      metric?.connectionName,
    ]
      .filter(Boolean)
      .join(" · "),
    period: periodLabel(goal.period, locale),
    progress,
    percent: progress === null ? null : percentText(progress, locale),
    // Without a value the target alone: the chip says "No data".
    value:
      current?.value == null
        ? t("targetOnly", { target: numbers.target })
        : t("valueOfTarget", {
            value: `${approximate ? "≈ " : ""}${numbers.value}`,
            target: numbers.target,
          }),
    approximate,
    status,
  };
}

/** The bar: full from 100 %, the tick and --ok once reached. */
function Progress({ row, label }: { row: GoalRow; label: string }) {
  return (
    <ProgressBar
      size="small"
      value={row.progress}
      tone={row.state === "reached" ? "ok" : "default"}
      label={label}
      {...(row.percent ? { valueText: row.percent } : {})}
    />
  );
}

/** "≈ 8,300 of 10,000 €", the approximation said in words too. */
function Value({ row, approximate }: { row: GoalRow; approximate: string }) {
  return (
    <span
      className="tabular-nums"
      {...(row.approximate ? { title: approximate } : {})}
    >
      {row.value}
      {row.approximate ? <span className="sr-only"> {approximate}</span> : null}
    </span>
  );
}

/** The columns; the same for the table and its skeleton. */
function useColumns(): DataTableColumn<GoalRow>[] {
  const t = useListText();
  const statusWidth = useMemo(
    () =>
      chipLeastWidth([
        t("status.reached"),
        t("status.reachedOn", { date: "30 Sep" }),
        t("status.toGo", { amount: "€1,700" }),
        t("status.noData"),
        t("status.unavailable"),
      ]),
    [t],
  );
  return useMemo(
    () => [
      {
        id: "goal",
        label: t("columns.goal"),
        role: "primary",
        cell: (row) => (
          <DataTableName
            title={row.goal.name}
            {...(row.line ? { description: row.line } : {})}
          />
        ),
        sortValue: (row) => row.goal.name,
      },
      {
        id: "period",
        label: t("columns.period"),
        // Stacked rows say it after the value, without its label.
        omittable: true,
        cell: (row) => row.period,
      },
      {
        id: "progress",
        label: t("columns.progress"),
        // The bar (12 rem) and its 7-figure slot beside it: a narrower
        // column would put the percent under the track.
        minWidth: 14,
        // Stacked rows show the bar in their phoneDetail.
        omittable: true,
        cell: (row) => (
          <Progress
            row={row}
            label={t("progressLabel", { name: row.goal.name })}
          />
        ),
        sortValue: (row) => row.progress,
      },
      {
        id: "value",
        label: t("columns.value"),
        align: "end",
        // "€8,300 of €10,000" on one line.
        minWidth: 9,
        omittable: true,
        cell: (row) => <Value row={row} approximate={t("approximate")} />,
      },
      {
        id: "status",
        label: t("columns.status"),
        role: "status",
        minWidth: statusWidth,
        cell: (row) => (
          <StatusChip tone={STATUS_TONES[row.state]}>{row.status}</StatusChip>
        ),
      },
      {
        id: "usedOn",
        label: t("columns.usedOn"),
        // The first to give way, and then gone from the row's line too:
        // a count that matters when deleting, where the dashboards are
        // named.
        priority: "low",
        omittable: true,
        align: "end",
        cell: (row) => t("usedOn", { count: row.goal.dashboards.length }),
      },
    ],
    [t, statusWidth],
  );
}

const GOALS_TABLE = "goals-table";
/** How long a closing layer may hold the focus after a delete. */
const FOCUS_WAIT_MS = 1000;

/** The goal ids of the table's row links, in the order shown. */
function shownGoalIds(): string[] {
  const table = document.querySelector(`[data-testid="${GOALS_TABLE}"]`);
  const ids: string[] = [];
  for (const link of table?.querySelectorAll<HTMLAnchorElement>(
    'a[href]:not([aria-hidden="true"])',
  ) ?? []) {
    const id = new URL(link.href, window.location.href).searchParams.get(
      "goal",
    );
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** The row after `id`, or the one before it when it is the last. */
function neighbourOf(id: string): string | null {
  const ids = shownGoalIds();
  const at = ids.indexOf(id);
  return at === -1 ? null : (ids[at + 1] ?? ids[at - 1] ?? null);
}

/** Focuses the row link of `next`, else the header's New goal. */
function focusAfterDelete(next: string | null) {
  const table = document.querySelector(`[data-testid="${GOALS_TABLE}"]`);
  const link = next
    ? [
        ...(table?.querySelectorAll<HTMLAnchorElement>(
          'a[href]:not([aria-hidden="true"])',
        ) ?? []),
      ].find(
        (anchor) =>
          new URL(anchor.href, window.location.href).searchParams.get(
            "goal",
          ) === next,
      )
    : undefined;
  // The page's New goal: the copy that can be reached now (the header's,
  // or the pinned bar's while the header is scrolled away; the other one
  // is inert).
  const fallback = [
    ...document.querySelectorAll<HTMLElement>("[data-goals-new]"),
  ].find((button) => !button.closest("[inert]"));
  (link ?? fallback)?.focus();
}

/** "6 goals, 2 reached" for the header. */
export function goalsDescription(
  goals: readonly Goal[],
  t: WebTranslator<"goals.list">,
): string {
  const reached = goals.filter((goal) => goalState(goal) === "reached").length;
  return reached > 0
    ? t("descriptionReached", { count: goals.length, reached })
    : t("description", { count: goals.length });
}

/**
 * The Goals page body: header, tiles, toolbar, table and flyout, or the
 * header and the first-use empty state while the workspace has no goal.
 */
export function GoalsList({
  workspaceId,
  goals,
  metrics,
  timeZone,
  currency,
  can,
}: {
  workspaceId: string;
  goals: readonly Goal[];
  metrics: readonly WorkspaceMetric[];
  /** The workspace's zone: when a goal was reached. */
  timeZone: string;
  currency: StudioCurrency;
  can: GoalPermissions;
}) {
  const t = useListText();
  const page = useT("goals");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const notify = useNotify();
  const confirm = useConfirmation();
  const { shallow } = useUrlState();
  const canPick = goalMetrics(metrics).length > 0;
  const mayCreate = can.create && canPick;

  const { query, change, type } = useListQuery(
    (params) =>
      parseGoalQuery({
        show: params.get("show") ?? undefined,
        q: params.get("q") ?? undefined,
      }),
    goalQueryParams,
  );
  const raw = useSearchParams().get("goal");
  const ids = useMemo(() => new Set(goals.map((goal) => goal.id)), [goals]);
  const createReason = can.createReason;
  const flyout = useFlyoutParam("goal", {
    valid: (value) => (value === "new" ? mayCreate : ids.has(value)),
    invalidNotice:
      raw === "new" ? (createReason ?? t("goalGone")) : t("goalGone"),
  });
  const open =
    flyout.value === null
      ? null
      : flyout.value === "new"
        ? "new"
        : (goals.find((goal) => goal.id === flyout.value) ?? null);

  const rows = useMemo(
    () =>
      [...goals]
        .sort((a, b) =>
          a.name.localeCompare(b.name, locale, { sensitivity: "base" }),
        )
        .map((goal) =>
          rowOf(goal, findMetric(metrics, goal), timeZone, locale, t),
        ),
    [goals, metrics, timeZone, locale, t],
  );
  const search = useDeferredValue(query.q);
  const counts = useMemo(() => goalCounts(goals, search), [goals, search]);
  const shown = useMemo(() => {
    const visible = new Set(
      filterGoals(goals, query.show, search).map((goal) => goal.id),
    );
    return rows.filter((row) => visible.has(row.goal.id));
  }, [goals, rows, query.show, search]);
  const columns = useColumns();
  const number = new Intl.NumberFormat(locale);
  const filtered = query.show !== "all" || search.trim() !== "";
  const hasGoals = goals.length > 0;

  const pendingFocus = useRef<{
    deleted: string;
    next: string | null;
    until: number;
  } | null>(null);
  // The list read again after a delete: move the focus on, unless the row
  // is still there (a refresh that came before the delete counted) or the
  // reader moved the focus meanwhile. A layer that is still closing (the
  // question, the flyout) has it for a moment: wait for it to let go.
  useEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    if (goals.some((goal) => goal.id === pending.deleted)) {
      pendingFocus.current = null;
      return;
    }
    let frame = 0;
    const settle = () => {
      if (pendingFocus.current !== pending) return;
      const active = document.activeElement;
      if (!active || active === document.body) {
        pendingFocus.current = null;
        focusAfterDelete(pending.next);
      } else if (
        active.closest('[role="dialog"], [role="alertdialog"]') &&
        Date.now() < pending.until
      ) {
        frame = requestAnimationFrame(settle);
      } else {
        pendingFocus.current = null;
      }
    };
    settle();
    return () => cancelAnimationFrame(frame);
  }, [goals]);

  const busy = useRef(false);
  async function remove(goal: Goal) {
    if (busy.current || !can.remove) return;
    busy.current = true;
    try {
      const names = goal.dashboards.map((dashboard) => dashboard.name);
      const sure = await confirm.ask({
        title: t("deleteTitle", { name: goal.name }),
        text:
          names.length > 0
            ? t("deleteUsedOn", {
                names: new Intl.ListFormat(locale, {
                  type: "conjunction",
                }).format(names),
              })
            : t("deleteNotUsed"),
        confirm: t("deleteConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) return;
      await deleteGoal(workspaceId, goal.id);
      // Where the focus goes once the row is gone (I2): the next row, the
      // previous one, or New goal when none is left.
      pendingFocus.current = {
        deleted: goal.id,
        next: neighbourOf(goal.id),
        until: Date.now() + FOCUS_WAIT_MS,
      };
      // Its flyout goes first, so the list read next never finds an id
      // that is gone in the URL.
      if (flyout.value === goal.id) shallow({ goal: null }, "replace");
      notify({ kind: "success", title: t("deleted", { name: goal.name }) });
      router.refresh();
    } catch (cause) {
      notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    } finally {
      busy.current = false;
    }
  }

  const newGoal = (
    <Button
      icon="plus"
      data-goals-new=""
      disabled={!mayCreate}
      {...(!mayCreate && createReason ? { disabledReason: createReason } : {})}
      onClick={() => flyout.open("new")}
    >
      {t("newGoal")}
    </Button>
  );

  const empty = !hasGoals ? (
    <EmptyState
      icon="goal"
      title={t("emptyTitle")}
      // A role that cannot add goals reads why, not a disabled button.
      description={can.create ? t("emptyDescription") : t("emptyReadOnly")}
      {...(can.create ? { action: newGoal } : {})}
    />
  ) : (
    <EmptyState
      icon="search"
      title={t("filteredTitle")}
      description={t("filteredDescription")}
      action={
        <Button
          variant="secondary"
          onClick={() => change({ show: "all", q: "" })}
        >
          {t("clearFilters")}
        </Button>
      }
    />
  );

  // A viewer's rows have no menu: the row opens the goal read-only.
  const menuProps:
    | {
        rowMenu: (row: GoalRow) => ReactNode;
        rowMenuLabel: (row: GoalRow) => string;
      }
    | { rowMenu?: never; rowMenuLabel?: never } =
    can.edit || can.remove
      ? {
          rowMenu: (row) => (
            <>
              <DropdownMenuItem
                icon="pencil"
                disabled={!can.edit}
                onClick={() => flyout.open(row.goal.id)}
              >
                {t("edit")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon="trash"
                tone="danger"
                disabled={!can.remove}
                {...(!can.remove && can.removeReason
                  ? { disabledReason: can.removeReason }
                  : {})}
                onClick={() => void remove(row.goal)}
              >
                {t("delete")}
              </DropdownMenuItem>
            </>
          ),
          rowMenuLabel: (row) => t("menuLabel", { name: row.goal.name }),
        }
      : {};

  return (
    <>
      <PageHeader
        title={page("title")}
        description={goalsDescription(goals, t)}
        primaryAction={newGoal}
      />
      {hasGoals ? (
        <>
          <StatTileGroup label={t("tilesLabel")}>
            {(["all", ...GOAL_SHOWS] as const).map((show) => (
              <StatTile
                key={show}
                label={t(`tiles.${show}`)}
                value={number.format(counts[show])}
                description={t(`tileDescriptions.${show}`)}
                tone={TILE_TONES[show]}
                pressed={query.show === show}
                onPressedChange={(on) => {
                  const next = on ? show : "all";
                  if (next !== query.show) change({ ...query, show: next });
                }}
              />
            ))}
          </StatTileGroup>
          <Toolbar
            label={t("toolbarLabel")}
            search={{
              value: query.q,
              onValueChange: (q) => type({ ...query, q }),
              label: t("searchLabel"),
              placeholder: t("searchPlaceholder"),
              clearLabel: t("clearSearch"),
            }}
            count={
              filtered
                ? t("countOf", {
                    shown: number.format(shown.length),
                    total: number.format(goals.length),
                  })
                : t("count", { count: goals.length })
            }
          />
        </>
      ) : null}
      <DataTable<GoalRow>
        label={t("tableLabel")}
        data-testid={GOALS_TABLE}
        sortByLabels={{
          label: t("sortBy.label"),
          ascending: t("sortBy.ascending"),
          descending: t("sortBy.descending"),
        }}
        columns={columns}
        rows={shown}
        rowKey={(row) => row.goal.id}
        locale={locale}
        rowLink={(row, content) => (
          <ShallowLink href={flyout.href(row.goal.id)}>{content}</ShallowLink>
        )}
        {...menuProps}
        // Stacked rows: the bar with its percent, then the value. Seen
        // only: the Progress and Value cells, given way there, still
        // tell assistive technology, so it hears each once.
        phoneDetail={(row) => (
          <span
            aria-hidden="true"
            data-testid="goal-row-detail"
            className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
          >
            <Progress
              row={row}
              label={t("progressLabel", { name: row.goal.name })}
            />
            <Value row={row} approximate={t("approximate")} />
            <span className="text-ink-muted">{row.period}</span>
          </span>
        )}
        empty={empty}
      />
      <GoalFlyout
        workspaceId={workspaceId}
        goal={open}
        metrics={metrics}
        currency={currency}
        can={{
          edit: open === "new" ? mayCreate : can.edit,
          remove: can.remove,
        }}
        removeReason={can.removeReason ?? undefined}
        onOpenChange={(next) => {
          if (!next) flyout.close();
        }}
        onSaved={(goal, created) => {
          notify({
            kind: "success",
            title: created
              ? t("created", { name: goal.name })
              : t("saved", { name: goal.name }),
          });
          // Clean already: the flyout's parameter goes in place (never a
          // step back after a save), and the list is read again.
          shallow({ goal: null }, "replace");
          router.refresh();
        }}
        onDelete={(goal) => void remove(goal)}
      />
      {confirm.dialog}
    </>
  );
}

/**
 * The Goals page while it loads, shaped like the page so nothing jumps
 * when it arrives: the tiles without figures, the toolbar and the
 * table's skeleton rows.
 */
export function GoalsListSkeleton() {
  const t = useListText();
  const columns = useColumns();
  return (
    <>
      <StatTileGroup
        label={t("tilesLabel")}
        // The loaded group's shape on a phone (its tiles are filters).
        phoneLayout="compact"
        aria-busy="true"
      >
        {(["all", ...GOAL_SHOWS] as const).map((show) => (
          <StatTile
            key={show}
            label={t(`tiles.${show}`)}
            value="–"
            description={t(`tileDescriptions.${show}`)}
            tone={TILE_TONES[show]}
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
      <DataTable<GoalRow>
        label={t("tableLabel")}
        sortByLabels={{
          label: t("sortBy.label"),
          ascending: t("sortBy.ascending"),
          descending: t("sortBy.descending"),
        }}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.goal.id}
        // The menu column too, so the rows keep their shape.
        rowMenu={() => null}
        rowMenuLabel={() => ""}
        loading
        loadingRows={4}
        empty={null}
      />
    </>
  );
}
