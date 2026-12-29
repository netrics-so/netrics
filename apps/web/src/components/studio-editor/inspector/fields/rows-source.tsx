"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { InlineMessage } from "@netrics/ui/components/inline-message";
import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { NumberField } from "@netrics/ui/components/number-field";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Select } from "@netrics/ui/components/select";
import { TextLink } from "@netrics/ui/components/text-link";
import { focusables } from "@netrics/ui/lib/focusable";
import { useMemo, useRef, useState, type RefObject } from "react";

import type { PublishedModelCatalog, RowsWidgetData } from "@netrics/contracts";
import {
  ROWS_LIMIT_MAX,
  type DashboardDataFilter,
  type DataField,
  type RowsWidgetBinding,
  type RowsWidgetColumn,
} from "@netrics/domain";

import { useRowsData } from "@/components/studio/rows-widget";
import { useT } from "@/lib/i18n/client";
import {
  formulaDraftKey,
  typedStep,
  type EditStep,
  type StudioAction,
} from "@/lib/studio-document";
import { useTrackEdit } from "@/lib/studio-pending";
import {
  addColumnField,
  canAddColumn,
  columnNames,
  moveColumn,
  rememberRowsAttribution,
  replaceColumnField,
  rowsAttribution,
  rowsBindingAfterEdit,
  rowsBindingForModel,
  rowsBindingForTable,
  rowsConsent,
  rowsFilterFieldIds,
  rowsSourceFields,
  sameRowsSource,
  withPersonalFields,
  type RowsServerNamed,
  type RowsWidget,
} from "@/lib/studio-rows";
import type { BindableTable } from "@/lib/studio-tables";
import type { StudioConnection, StudioEnv } from "@/lib/studio-widgets";
import type { PreparationVersion } from "@/lib/use-preparation-versions";
import { dataHref } from "@/lib/build-links";

import { useUnfinishedRegistry } from "../../context/studio-context";
import { heldNumber, useHeld } from "../../session/use-held";
import { FilterExclusions } from "./filter-exclusions";
import { MeasureSourceField } from "./measure-source";
import { columnName, followEditedColumn, RowsColumns } from "./rows-columns";
import { TableFilterMappings } from "./table-mappings";
import { TableSourceSummary } from "./table-source";
import { TableVersionField } from "./table-version";
import { PinStatus, useHeldFieldIds } from "./table/pin-status";
import { useBoundTable } from "./table/use-bound-table";
import {
  usePersonalConfirmation,
  useRowsColumnChecks,
} from "../../shared/use-rows-consent";
import type { ListState } from "../../shared/use-option-list";
import { WidgetFilterField } from "./widget-filter";

type CatalogModel = PublishedModelCatalog["models"][number];

/*
 * A rows widget's Data tab (spec "Per type", the rows row; #948, ADR 0032
 * §7): its source (a table, with a preparation's version, or a published
 * model, each with its mark), the columns in order (`rows-columns.tsx`),
 * the sort, the number of rows, a row filter, the confirmation before a
 * personal field is shown on screens, and how the shared filters meet it.
 * Every edit goes through `rowsBindingAfterEdit`; the column, source and
 * version checks are `useRowsColumnChecks`, unchanged.
 */

/** "Maximum rows" while the widget is a rows widget. */
function rowsShown(widget: unknown): boolean {
  return (widget as { type?: string }).type === "rows";
}

export function RowsFields({
  widget,
  models,
  tables,
  tableList,
  modelList,
  connections,
  filters,
  env,
  dispatch,
  workspaceId,
  slideId = null,
  removed,
  versions: givenVersions,
  preview,
  probeColumns,
}: {
  widget: RowsWidget;
  models: readonly CatalogModel[];
  tables: readonly BindableTable[];
  /** How the tables' read stands, and its retry. */
  tableList?: ListState | undefined;
  /** How the published models' read stands, and its retry. */
  modelList?: ListState | undefined;
  connections?: Readonly<Record<string, StudioConnection>>;
  filters: DashboardDataFilter[];
  /**
   * The canvas environment (`useStudio().env`): the preview the fields
   * read is the one the canvas shows.
   */
  env: StudioEnv;
  dispatch: (action: StudioAction) => void;
  workspaceId: string;
  /** Where the widget's held texts sit. */
  slideId?: string | null;
  /** The Studio's removal notice with Undo (`useRemovalNotice`). */
  removed?: (input: { text: string }) => void;
  /** Published versions, for tests; otherwise loaded. */
  versions?: PreparationVersion[];
  /** The widget's preview, for tests; otherwise read (`useRowsData`). */
  preview?: RowsWidgetData | null;
  /** The server's check of a proposed binding, for tests. */
  probeColumns?: (binding: RowsWidgetBinding) => Promise<RowsServerNamed>;
}) {
  const t = useT("data.dashboard.rows"),
    dashboardT = useT("data.dashboard"),
    own = useT("studio.fields.rows");
  const binding = widget.binding;
  const source = binding.source;
  const tableRef = "table" in source ? source.table : null;
  // The table at its pinned version, as the table-bound measure reads it.
  const {
    listed,
    preparationId,
    output,
    loaded,
    versions,
    pin,
    table,
    unresolved,
  } = useBoundTable(tableRef, {
    tables,
    workspaceId,
    ...(givenVersions ? { versions: givenVersions } : {}),
  });
  const fields = useMemo(
    () => rowsSourceFields(source, tables, models, table),
    [source, tables, models, table],
  );
  // Where the focus goes once a personal-field question is answered: the
  // control that asked, told when it asks (read at the answer).
  const asker = useRef<() => HTMLElement | null>(() => null);
  const [returnTo] = useState<RefObject<HTMLElement | null>>(() => ({
    get current() {
      return asker.current();
    },
  }));
  const sourceRef = useRef<HTMLDivElement>(null);
  const versionRef = useRef<HTMLDivElement>(null);
  // A held text's link to a column's field, while the columns wait for
  // the pinned version's fields, leads to the status.
  const heldHere = useHeldFieldIds(widget.id, "data");
  const versionControl = () =>
    versionRef.current?.querySelector<HTMLElement>('[role="combobox"]') ??
    focusables(versionRef.current)[0] ??
    null;
  const fromSource = () => {
    asker.current = () => focusables(sourceRef.current)[0] ?? null;
  };
  const { confirm, dialog } = usePersonalConfirmation(returnTo);
  const track = useTrackEdit();
  const registry = useUnfinishedRegistry();
  // A field classified personal after the widget was chosen (a
  // preparation's input, say): the read refuses it and names the columns
  // (#948), which the confirmation then names too.
  const read = useRowsData(widget, env);
  const data = preview === undefined ? read.data : preview;
  // The union of what the catalogue and the server's last refusal say
  // (#948); confirming adds exactly the fields named.
  const refusal: RowsServerNamed =
    data?.error === "rows_personal_field_unconfirmed"
      ? {
          checked: true,
          columns:
            data.personalColumns ?? binding.columns.map((column) => column.id),
          fields: data.personalFieldIds ?? [],
          ...(data.personalColumnFields
            ? { byColumn: data.personalColumnFields }
            : {}),
        }
      : {};
  const pending = rowsConsent(binding, binding.columns, fields, refusal);
  const toConfirm = pending.confirm ?? [];
  const confirmedNames = binding.columns
    .filter((column) =>
      (
        fields.find((field) => field.id === column.id)?.displayed ?? [column.id]
      ).some((id) => binding.personalFields?.includes(id)),
    )
    .map((column) => columnNames([column.id], binding.columns, fields)[0]!);
  const filterFields: DataField[] = fields.map((field) => ({
    id: field.id,
    name: field.name,
    type: field.type,
    nullable: true,
  }));

  /**
   * The binding as `next`; `dataFilters`, the shared filters with the
   * mappings proposed for a new source, go in the same undo step (#1466).
   */
  const set = (
    next: RowsWidgetBinding,
    options: { step?: EditStep; dataFilters?: DashboardDataFilter[] } = {},
  ) =>
    dispatch({
      type: "updateWidget",
      widgetId: widget.id,
      patch: { binding: next },
      ...options,
    });
  /** Applies an edit; `touched` are the fields it chose again. */
  const update = (
    patch: Partial<RowsWidgetBinding>,
    touched: readonly string[] = [],
    step?: EditStep,
  ) =>
    set(
      rowsBindingAfterEdit(
        binding,
        { ...binding, ...patch },
        fields,
        touched,
        rowsAttribution(widget.id),
      ),
      step ? { step } : {},
    );
  const { latest, changeColumns, switchSource, switchVersion } =
    useRowsColumnChecks({
      widget,
      binding,
      source,
      tableRef,
      listed,
      versions,
      fields,
      tables,
      models,
      filters,
      workspaceId,
      probeColumns,
      confirm,
      track,
      set,
      // An accepted switch of the source drops the unapplied filter; the
      // field shows the filter as it is again.
      setDraft: (next) => {
        if (next === undefined) registry?.clear(formulaDraftKey(widget));
      },
      setShowFilter: () => undefined,
      setFilterError: () => undefined,
    });
  /**
   * One column edited (its heading, its format): a new column object, so
   * a code held for its currency box goes with it (`followEditedColumn`).
   */
  const editColumn = (
    index: number,
    edit: (column: RowsWidgetColumn) => RowsWidgetColumn,
    step?: EditStep,
  ) => {
    const before = binding.columns[index];
    if (!before) return;
    const after = edit(before);
    followEditedColumn(
      registry,
      widget.id,
      before,
      after,
      own("currencyOf", { name: columnName(after, fields) }),
    );
    update(
      {
        columns: binding.columns.map((column, at) =>
          at === index ? after : column,
        ),
      },
      [],
      step,
    );
  };
  const sortLabel = (columnId: string) => {
    const column = binding.columns.find((entry) => entry.id === columnId);
    return column ? columnName(column, fields) : columnId;
  };
  const limit = useHeld({
    key: `field:${widget.id}:rowsLimit`,
    value: binding.limit,
    at: {
      widgetId: widget.id,
      slideId,
      tab: "data",
      fieldId: `rows-limit-${widget.id}`,
      label: t("limit"),
      live: rowsShown,
    },
    parse: heldNumber(),
  });
  const kind =
    "modelId" in source
      ? "model"
      : (listed?.kind ?? (preparationId ? "prepared" : "source"));

  return (
    <>
      {dialog}
      <div ref={sourceRef}>
        <MeasureSourceField
          current={"table" in source ? source : { modelId: source.modelId }}
          models={models}
          tables={tables}
          {...(connections ? { connections } : {})}
          tableList={tableList}
          modelList={modelList}
          usable={(candidate) =>
            rowsSourceFields(candidate, tables, models).length > 0
          }
          unusableLabel={(name) => t("noColumnsOption", { name })}
          unusableHelp={t("noColumnsHelp")}
          onModel={(next) => {
            if (sameRowsSource(source, { modelId: next.modelId })) return;
            fromSource();
            const made = rowsBindingForModel(next, tables, models);
            if (!made) return;
            void switchSource(
              made,
              rowsSourceFields(made.source, tables, models),
            );
          }}
          onTable={(next) => {
            if (sameRowsSource(source, { table: { ref: next.id } })) return;
            fromSource();
            const made = rowsBindingForTable(next, filters, models);
            if (!made) return;
            void switchSource(
              made.binding,
              rowsSourceFields(made.binding.source, [next], models),
              made.filters,
            );
          }}
        />
      </div>
      {table && tableRef ? (
        <TableSourceSummary
          table={listed ?? table}
          {...(connections ? { connections } : {})}
        />
      ) : null}
      <InlineMessage tone="muted">
        {kind === "model"
          ? t("sourceHelpModel")
          : kind === "prepared"
            ? t("sourceHelpPrepared")
            : t("sourceHelpTable")}
      </InlineMessage>
      {tableRef && preparationId !== undefined ? (
        <div ref={versionRef} className="contents">
          <TableVersionField
            latest={listed?.schemaVersion}
            output={output}
            pinned={tableRef.version}
            versions={versions}
            failed={loaded.failed}
            hasMore={!givenVersions && loaded.hasMore}
            onLoadMore={loaded.loadMore}
            onChange={(version) => {
              // Version asks now: its question gives the focus back here.
              asker.current = () => versionControl();
              void switchVersion(version);
            }}
          />
        </div>
      ) : null}
      {tableRef ? (
        <p className="m-0 flex">
          <TextLink size="small" href={dataHref(workspaceId)}>
            {dashboardT("table.editData")}
          </TextLink>
        </p>
      ) : null}
      {unresolved ? (
        <PinStatus
          pin={pin}
          version={tableRef?.version}
          onRetry={loaded.retry}
          standsFor={heldHere}
        />
      ) : (
        <>
          <RowsColumns
            widgetId={widget.id}
            slideId={slideId}
            columns={binding.columns}
            fields={fields}
            canAdd={canAddColumn(binding)}
            fieldsKnown={fields.length > 0}
            onAsk={(target) => {
              asker.current = target;
            }}
            onField={(index, fieldId) => {
              const column = binding.columns[index];
              if (!column) return;
              return changeColumns(
                replaceColumnField(column.id, fieldId),
                [fieldId],
                column.id,
              );
            }}
            onAdd={(fieldId) =>
              changeColumns(addColumnField(fieldId), [fieldId], fieldId)
            }
            onLabel={(index, label) =>
              editColumn(
                index,
                (entry) => {
                  const { label: _label, ...rest } = entry;
                  return label.trim() ? { ...rest, label } : rest;
                },
                "typing",
              )
            }
            onFormat={(index, format) =>
              editColumn(index, (column) => {
                const { format: _format, ...rest } = column;
                return format ? { ...rest, format } : rest;
              })
            }
            onMove={(index, by) =>
              update({ columns: moveColumn(binding.columns, index, by) })
            }
            onRemove={(index) => {
              const column = binding.columns[index];
              if (!column || binding.columns.length <= 1) return;
              // A step of its own, as every edit but typing: the notice's
              // Undo takes back exactly the removal.
              update({
                columns: binding.columns.filter((_, at) => at !== index),
              });
              removed?.({
                text: own("columnRemoved", {
                  name: columnName(column, fields),
                }),
              });
            }}
          />
          <Field label={t("sort")} description={t("sortHelp")}>
            <Select
              value={binding.sort.columnId}
              options={binding.columns.map((column) => ({
                value: column.id,
                label: sortLabel(column.id),
              }))}
              onValueChange={(columnId) =>
                update({
                  sort: { columnId, direction: binding.sort.direction },
                })
              }
            />
          </Field>
          <SegmentedControl
            label={t("direction")}
            value={binding.sort.direction}
            options={[
              { value: "asc", label: t("ascending") },
              { value: "desc", label: t("descending") },
            ]}
            onValueChange={(direction) =>
              update({
                sort: {
                  columnId: binding.sort.columnId,
                  direction: direction as "asc" | "desc",
                },
              })
            }
          />
          <Field
            label={t("limit")}
            description={t("limitHelp", { max: ROWS_LIMIT_MAX })}
          >
            <NumberField
              id={`rows-limit-${widget.id}`}
              value={binding.limit}
              min={1}
              max={ROWS_LIMIT_MAX}
              step={1}
              text={limit.text}
              onTextChange={limit.onTextChange}
              onValueChange={(next, how) => {
                if (next !== null && next !== binding.limit)
                  update({ limit: next }, [], typedStep(how));
              }}
              labels={{
                increment: own("increase"),
                decrement: own("decrease"),
              }}
            />
          </Field>
          <WidgetFilterField
            widget={widget}
            slideId={slideId}
            // Another source: the filter field starts again.
            key={JSON.stringify(source)}
            label={t("filter")}
            fields={filterFields}
            published={binding.filter}
            onApply={(filter) => {
              if (filter) {
                // Applying a filter chooses the fields it names again.
                update({ filter }, rowsFilterFieldIds(filter));
                return;
              }
              const { filter: _filter, ...rest } = binding;
              set(
                rowsBindingAfterEdit(
                  binding,
                  rest,
                  fields,
                  [],
                  rowsAttribution(widget.id),
                ),
              );
            }}
          />
          {confirmedNames.length > 0 || toConfirm.length > 0 ? (
            <InspectorSection title={t("personal")}>
              {confirmedNames.length > 0 ? (
                <InlineMessage tone="muted" live="status">
                  {t("personalShown", { names: confirmedNames.join(", ") })}
                </InlineMessage>
              ) : null}
              {toConfirm.length > 0 ? (
                <>
                  <InlineMessage tone="muted">
                    {t("personalPending", { names: toConfirm.join(", ") })}
                  </InlineMessage>
                  <div>
                    <Button
                      size="small"
                      variant="secondary"
                      onClick={(event) => {
                        const button = event.currentTarget;
                        asker.current = () => button;
                        void track(
                          (async () => {
                            if (!(await confirm(toConfirm))) return;
                            rememberRowsAttribution(
                              widget.id,
                              latest.current.columns,
                              fields,
                              refusal,
                            );
                            // Exactly the fields named, on the binding as
                            // it is.
                            const now = rowsConsent(
                              latest.current,
                              latest.current.columns,
                              fields,
                              refusal,
                            );
                            set(
                              withPersonalFields(
                                latest.current,
                                now.personalFields,
                              ),
                            );
                          })(),
                        );
                      }}
                    >
                      {t("personalAllow")}
                    </Button>
                  </div>
                </>
              ) : null}
            </InspectorSection>
          ) : null}
          {table && tableRef ? (
            <TableFilterMappings
              table={table}
              filters={filters}
              exclusions={binding.exclusions}
              onChange={(dataFilters) =>
                dispatch({ type: "updateSettings", patch: { dataFilters } })
              }
            />
          ) : null}
          <FilterExclusions
            filters={filters}
            exclusions={binding.exclusions}
            onChange={(exclusions, step) => update({ exclusions }, [], step)}
          />
        </>
      )}
    </>
  );
}
