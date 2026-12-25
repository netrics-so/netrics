"use client";

import { Button } from "@netrics/ui/components/button";
import { TextLink } from "@netrics/ui/components/text-link";
import { createContext, useContext, type ReactNode } from "react";

import type { DashboardWidget } from "@netrics/contracts";

import {
  measureQueryBinding,
  tableBindingFieldIds,
  tableRefKey,
  type DashboardMeasureView,
} from "@netrics/domain";

import { ConnectorMark } from "@/components/data-area/connector-mark";
import { useT } from "@/lib/i18n/client";
import {
  isTableMeasureWidget,
  optionsWithoutValue,
  tableFormulaRefs,
  tableGroupByForView,
  tableOffersLine,
  tableValuesForView,
  tableWidgetPatch,
  type BindableTable,
  type TableMeasureWidget,
} from "@/lib/studio-tables";
import type { StudioConnection } from "@/lib/studio-widgets";

import { useUnfinishedRegistry } from "../../context/studio-context";
import { followEditedValue } from "./measure-formats";
import { GroupByField, LimitField } from "./measure-query";
import type { MeasureFieldsProps } from "./measure-source";
import { InteractionField, limitForView, ViewField } from "./measure-view";
import { FilterExclusions } from "./filter-exclusions";
import { TableFilterMappings } from "./table-mappings";
import { TablePeriodFields, TableValuesField } from "./table-values";
import { TableVersionField } from "./table-version";
import { useTablePick, type TablePickInput } from "./use-table-pick";
import { WidgetFilterField } from "./widget-filter";

/*
 * A measure widget bound directly to a table (spec "Per type", the
 * table-bound row; #947, ADR 0032; web UI redesign, stage 5, Task 15):
 * the source with its connection or kind, a preparation's version, then
 * the values, grouping, period, filter and shared filters on the table.
 * Its table, pin and proposed mappings come from `useTablePick`, read
 * once for both tabs (`TablePickScope`).
 */

type TablePick = ReturnType<typeof useTablePick>;

const TablePickContext = createContext<TablePick | null>(null);

/** What the hook reads for a widget not bound to a table: nothing. */
function noTable(widget: DashboardWidget): TableMeasureWidget {
  return {
    ...(widget as unknown as TableMeasureWidget),
    binding: { table: { ref: "" }, values: [], groupBy: [], exclusions: [] },
    options: { view: "value", limit: 20 },
  };
}

/**
 * Reads a table-bound measure's table once for its Data and Style tabs.
 * Around every widget's tabs, whatever its type, so choosing another
 * type or source never remounts them (the focus stays where it was); for
 * a widget not bound to a table it reads nothing and provides null.
 */
export function TablePickScope({
  widget,
  children,
  ...input
}: Omit<TablePickInput, "widget"> & {
  widget: DashboardWidget;
  children: ReactNode;
}) {
  const bound = isTableMeasureWidget(widget) ? widget : null;
  const pick = useTablePick({ ...input, widget: bound ?? noTable(widget) });
  return (
    <TablePickContext.Provider value={bound ? pick : null}>
      {children}
    </TablePickContext.Provider>
  );
}

/** The widget's table as `TablePickScope` read it; null when unbound. */
export function useTablePickOrNull(): TablePick | null {
  return useContext(TablePickContext);
}

/** The widget's table as `TablePickScope` read it. */
export function useTablePickScope(): TablePick {
  const pick = useContext(TablePickContext);
  if (!pick) throw new Error("useTablePickScope: no TablePickScope");
  return pick;
}

/** The chosen table: its connection with the connector's mark, or its kind. */
export function TableSourceSummary({
  table,
  connections = {},
}: {
  table: BindableTable;
  connections?: Readonly<Record<string, StudioConnection>>;
}) {
  const t = useT("data.dashboard");
  const connection = table.connectionId
    ? connections[table.connectionId]
    : undefined;
  const kind = connection
    ? t("table.connection", { name: connection.name })
    : table.kind === "prepared"
      ? t("table.kindPrepared")
      : table.kind === "manual"
        ? t("table.kindManual")
        : null;
  return (
    <p className="m-0 flex min-w-0 items-start gap-2 text-[13px] leading-5 text-ink-muted">
      {connection ? (
        <ConnectorMark
          name={connection.connector?.name ?? connection.name}
          logo={connection.connector?.logo ?? null}
          tile
        />
      ) : null}
      <span className="min-w-0 break-words">
        {kind ? `${kind} ` : ""}
        {t("table.readsDirectly")}
      </span>
    </p>
  );
}

/**
 * A table-bound widget's Data tab after its Type and Source. While a pinned
 * version's fields are not known nothing that depends on them is offered
 * (#947 review): a status while they load, an error with "Try again".
 */
export function TableMeasureDataFields({
  widget,
  givenVersions = false,
  ...props
}: MeasureFieldsProps & {
  widget: TableMeasureWidget;
  /** The versions came from the test, not the server. */
  givenVersions?: boolean;
}) {
  const t = useT("data.dashboard");
  const { filters, dispatch } = props;
  const pick = useTablePickScope();
  const registry = useUnfinishedRegistry();
  const fieldsT = useT("studio.fields.measure");
  const { binding, table, model, update, loaded } = pick;
  const view = widget.options.view;
  const at = { widgetId: widget.id, slideId: props.slideId };
  const refs = tableFormulaRefs(table?.fields ?? []);
  const fields = (table?.fields ?? [])
    .filter((field) => field.type !== "json")
    .map((field) => ({ ...field, nullable: true }));
  const patch = (next: typeof binding, touched: readonly string[]) =>
    dispatch({
      type: "updateWidget",
      widgetId: widget.id,
      patch: tableWidgetPatch(widget, next, table, filters, touched),
    });
  return (
    <>
      {table ? (
        <TableSourceSummary table={table} connections={props.connections} />
      ) : null}
      {pick.preparationId !== undefined ? (
        <TableVersionField
          latest={pick.listed?.schemaVersion}
          output={pick.output}
          pinned={binding.table.version}
          versions={pick.versions}
          failed={loaded.failed}
          hasMore={!givenVersions && loaded.hasMore}
          onLoadMore={loaded.loadMore}
          onChange={(version) =>
            // Another version may type its fields otherwise: the next save
            // records them as that version has them.
            update(
              {
                table: {
                  ref: binding.table.ref,
                  ...(version === undefined ? {} : { version }),
                },
              },
              Object.keys(binding.fieldTypes ?? {}),
            )
          }
        />
      ) : null}
      <p className="m-0 text-[13px] leading-5">
        <TextLink href={`/workspaces/${props.workspaceId}/data`}>
          {t("table.editData")}
        </TextLink>
      </p>
      {pick.unresolved ? (
        <TablePinStatus />
      ) : (
        <>
          <TableValuesField
            view={view}
            values={binding.values}
            table={table}
            onValue={(index, next) => {
              const values = binding.values.map((entry, position) =>
                position === index ? next : entry,
              );
              // A held currency code follows the edited value.
              followEditedValue(
                registry,
                widget.id,
                binding.values[index],
                next,
                table,
                (name) => fieldsT("currencyOf", { name }),
              );
              update(
                { values },
                // The field chosen; one no longer read drops its type
                // anyway, one still read elsewhere keeps it.
                next.fieldId === undefined ? [] : [next.fieldId],
              );
            }}
            onAdd={() =>
              update({ values: [...binding.values, { op: "count" }] })
            }
            onRemove={(index) =>
              update(
                {
                  values: binding.values.filter(
                    (_, position) => position !== index,
                  ),
                },
                [],
                optionsWithoutValue(
                  widget.options,
                  index,
                  binding.values.length,
                ),
              )
            }
          />
          <GroupByField
            view={view}
            dimensions={model?.dimensions ?? []}
            // A grouped field the table no longer has stays, to be removed.
            unavailable={binding.groupBy.filter(
              (field) =>
                !model?.dimensions.some((dimension) => dimension.id === field),
            )}
            groupBy={binding.groupBy}
            grains={binding.groupByGrain ?? {}}
            fixed={new Set()}
            onChange={(groupBy) =>
              // Only the fields newly grouped are chosen again.
              update(
                { groupBy },
                groupBy.filter((field) => !binding.groupBy.includes(field)),
              )
            }
            onGrainChange={(groupByGrain) => update({ groupByGrain })}
          />
          {view !== "value" || binding.groupBy.length ? (
            <LimitField
              at={at}
              value={widget.options.limit}
              onChange={(limit) =>
                dispatch({
                  type: "updateWidget",
                  widgetId: widget.id,
                  patch: { options: { ...widget.options, limit } },
                })
              }
            />
          ) : null}
          <TablePeriodFields
            period={widget.options.period}
            dateFieldId={binding.dateFieldId}
            table={table}
            onPeriod={(period) => {
              const { period: _period, ...rest } = widget.options;
              // Without a period its date is no longer read: its saved
              // type goes with it (#947 review).
              update({}, [], period ? { ...rest, period } : rest);
            }}
            onDateField={(dateFieldId) => {
              const { dateFieldId: _previous, ...rest } = binding;
              patch(
                dateFieldId === undefined ? rest : { ...rest, dateFieldId },
                dateFieldId === undefined ? [] : [dateFieldId],
              );
            }}
          />
          <WidgetFilterField
            widgetId={widget.id}
            key={tableRefKey(binding.table.ref)}
            fields={fields.filter((field) =>
              refs.some((ref) => ref.id === field.id),
            )}
            published={binding.filter}
            held={props.filterDraft}
            onHeld={props.onFilterDraftChange}
            onApply={(filter) => {
              const { filter: _previous, ...rest } = binding;
              // Applying a filter chooses the fields it names again.
              patch(
                filter ? { ...rest, filter } : rest,
                filter
                  ? tableBindingFieldIds({ values: [], groupBy: [], filter })
                  : [],
              );
            }}
          />
          {table ? (
            <TableFilterMappings
              table={table}
              filters={filters}
              exclusions={binding.exclusions}
              onChange={pick.setFilters}
            />
          ) : null}
          <FilterExclusions
            filters={filters}
            exclusions={binding.exclusions}
            onChange={(exclusions) => update({ exclusions })}
          />
          <InteractionField
            widget={{ ...widget, binding: measureQueryBinding(binding) }}
            filters={filters}
            update={(change) => update(change)}
          />
        </>
      )}
    </>
  );
}

/**
 * Why nothing that depends on a pinned version's fields is offered: they
 * are loading, or could not be loaded (with Try again).
 */
export function TablePinStatus() {
  const t = useT("data.dashboard");
  const { binding, pin, loaded } = useTablePickScope();
  const version = binding.table.version!;
  if (pin === "loading")
    return (
      <p role="status" className="m-0 text-[13px] leading-5 text-ink-muted">
        {t("table.pinLoading", { version })}
      </p>
    );
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <p role="alert" className="m-0 text-[13px] leading-5 text-bad">
        {t("table.pinFailed", { version })}
      </p>
      <Button size="small" variant="secondary" onClick={loaded.retry}>
        {t("retry")}
      </Button>
    </div>
  );
}

/** A table-bound widget's View: a line needs a date or timestamp field. */
export function TableViewField({ widget }: { widget: TableMeasureWidget }) {
  const { binding, table, update, unresolved } = useTablePickScope();
  // Nothing to choose from until the pinned version's fields are known:
  // the Style tab says why, as the Data tab does.
  if (unresolved) return <TablePinStatus />;
  return (
    <ViewField
      view={widget.options.view}
      lineOff={!(table && tableOffersLine(table))}
      onView={(next: DashboardMeasureView) =>
        update(
          {
            values: tableValuesForView(next, binding.values),
            // A line keeps a date it groups by, else takes one.
            groupBy: table
              ? tableGroupByForView(next, binding.groupBy, table)
              : [],
          },
          [],
          {
            ...widget.options,
            view: next,
            limit: limitForView(next, widget.options.limit),
          },
        )
      }
    />
  );
}
