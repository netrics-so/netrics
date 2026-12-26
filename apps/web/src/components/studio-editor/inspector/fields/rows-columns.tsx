"use client";

import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Input } from "@netrics/ui/components/input";
import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { focusables } from "@netrics/ui/lib/focusable";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  fieldFits,
  type FieldFormat,
  type RowsWidgetColumn,
} from "@netrics/domain";

import { FormatField } from "@/components/data/fields/format-field";
import { formatChoice } from "@/lib/field-format";
import { useT } from "@/lib/i18n/client";
import type { RowsField } from "@/lib/studio-rows";

import { useUnfinishedRegistry } from "../../context/studio-context";
import type {
  UnfinishedText,
  UnfinishedTexts,
} from "../../session/unfinished-texts";
import { identityOf, valueIndex, type ValueIdentity } from "./measure-formats";

/*
 * A rows widget's columns (spec "Per type", the rows row; #948, #959; web
 * UI redesign, stage 5, Task 16): one `InspectorSection` per column, named
 * by the column, with its field, heading and number format, and Move up,
 * Move down and Remove as today's buttons; "Add column" chooses the field
 * of a new last column.
 *
 * The columns are one ordered list that never reorders by itself, as the
 * metric binding's filter rows (Task 14): Add puts the focus on the new
 * column's field once it is there; Remove on the next column's field,
 * else the previous one's; Move up and Move down keep it on the moved
 * column's same button, or on its other one when that became disabled.
 */

const noItems: readonly UnfinishedText[] = [];
const subscribeNone = () => () => undefined;

/**
 * The registry key of a column's partial currency code: by the column
 * object itself (`identityOf`, Task 15's model for a table value). The
 * draft keeps the object through a move, a removal, Undo and Redo; an edit
 * makes a new object for that column only (`followEditedColumn` moves the
 * code with it). A column of another binding (another source, a type
 * changed and back) is another object, so a code typed for one never shows
 * in another's box.
 */
export function columnFormatKey(
  widgetId: string,
  identity: ValueIdentity,
): string {
  return `field:${widgetId}:format:column:${identity}`;
}

/** The id of a column's currency box (an issue leads to it). */
export function columnCurrencyId(widgetId: string, columnId: string): string {
  return `rows-currency-${widgetId}-${columnId}`;
}

type RowsShape = {
  type?: string;
  id?: string;
  binding?: {
    columns?: readonly { id: string; format?: { kind?: string } }[];
  };
};

/**
 * Where the currency box of the column with `identity` is now: its id
 * while the rows widget has that column object and its format is an
 * amount of money; false while it is not (removed, edited into another
 * object, another kind, another binding). An entry that is false is
 * dormant: it holds nothing up, and Undo brings the column, and the code,
 * back.
 */
export function columnCurrencyBox(
  widget: unknown,
  identity: ValueIdentity,
): string | false {
  const rows = widget as RowsShape;
  const columns = rows.binding?.columns;
  if (rows.type !== "rows" || !columns || !rows.id) return false;
  const at = valueIndex(columns, identity);
  const column = at < 0 ? undefined : columns[at];
  return column?.format?.kind === "currency"
    ? columnCurrencyId(rows.id, column.id)
    : false;
}

/**
 * A held code after its column was edited (a heading, the format's other
 * parts): the edit is a new column object, so the code goes with it under
 * the new identity while the column still takes a currency, else it is
 * dropped with its issue. Undo brings the old object back without the
 * code (dormant), Redo the new one with it; no other column's code moves.
 */
export function followEditedColumn(
  registry: UnfinishedTexts | null,
  widgetId: string,
  before: RowsWidgetColumn,
  after: RowsWidgetColumn,
  /** The issue's label for the edited column. */
  label: string,
): void {
  if (!registry) return;
  const from = columnFormatKey(widgetId, identityOf(before));
  const entry = registry.items.find((item) => item.key === from);
  if (!entry) return;
  registry.clear(from);
  if (after.format?.kind !== "currency") return;
  const identity = identityOf(after);
  registry.set({
    ...entry,
    key: columnFormatKey(widgetId, identity),
    label,
    live: (widget) => columnCurrencyBox(widget, identity),
  });
}

/** A column's name: its heading, else its field's, else the field's id. */
export function columnName(
  column: RowsWidgetColumn,
  fields: readonly RowsField[],
): string {
  return (
    column.label ??
    fields.find((field) => field.id === column.id)?.name ??
    column.id
  );
}

/** Where the focus goes once the columns rendered after an edit. */
type Focus =
  | { kind: "field"; column: string }
  | { kind: "move"; column: string; button: "up" | "down" };

/**
 * A column that should take the focus once it is there (an added column,
 * a column whose field was changed: both wait for the server's check and
 * perhaps a question). `settled` once the check answered: if the column
 * is not there then (cancelled, refused, moot), the wish is dropped, so a
 * later Undo or edit that brings that field in does not pull the focus.
 */
type Awaited = { column: string; settled: boolean };

export function RowsColumns({
  widgetId,
  slideId,
  columns,
  fields,
  fieldsKnown = true,
  canAdd,
  onField,
  onAdd,
  onLabel,
  onFormat,
  onMove,
  onRemove,
  onAsk,
}: {
  widgetId: string;
  /** Where the widget's held texts sit. */
  slideId: string | null;
  columns: readonly RowsWidgetColumn[];
  /** The source's fields a column can show. */
  fields: readonly RowsField[];
  /**
   * Whether the source's fields are known (false: its list failed or it
   * is gone): a column's field is then named by its id, not "not in the
   * source", and nothing is said about free fields.
   */
  fieldsKnown?: boolean;
  /** Whether another column may be added (at most 8). */
  canAdd: boolean;
  /** The column at `index` shows another field (checked first). */
  onField: (index: number, fieldId: string) => Promise<unknown> | void;
  /** A new last column of `fieldId` (checked first). */
  onAdd: (fieldId: string) => Promise<unknown> | void;
  onLabel: (index: number, label: string) => void;
  onFormat: (index: number, format: FieldFormat | null) => void;
  onMove: (index: number, by: -1 | 1) => void;
  onRemove: (index: number) => void;
  /**
   * Told, before a field change or an add is checked, where the focus
   * belongs once a question it asks is answered (read then): the column's
   * Field once it is there, else the control that asked.
   */
  onAsk?: (target: () => HTMLElement | null) => void;
}) {
  const t = useT("data.dashboard.rows");
  const own = useT("studio.fields.rows");
  const registry = useUnfinishedRegistry();
  const items = useSyncExternalStore(
    registry?.subscribe ?? subscribeNone,
    () => registry?.items ?? noItems,
    () => noItems,
  );

  // By the column's field: a field is a column once in a binding.
  const fieldRefs = useRef(new Map<string, HTMLElement>());
  const upRefs = useRef(new Map<string, HTMLElement>());
  const downRefs = useRef(new Map<string, HTMLElement>());
  const addRef = useRef<HTMLDivElement>(null);
  const first = (element: HTMLElement | null | undefined) =>
    focusables(element ?? null)[0] ?? null;
  const ref =
    (map: Map<string, HTMLElement>, column: string) =>
    (element: HTMLElement | null) => {
      if (element) map.set(column, element);
      else map.delete(column);
    };
  const [focus, setFocus] = useState<Focus | null>(null);
  const [awaited, setAwaited] = useState<Awaited | null>(null);
  if (awaited) {
    if (columns.some((column) => column.id === awaited.column)) {
      setAwaited(null);
      setFocus({ kind: "field", column: awaited.column });
    } else if (awaited.settled) setAwaited(null);
  }
  const await_ = (column: string, work: Promise<unknown> | void) => {
    setAwaited({ column, settled: false });
    void Promise.resolve(work).finally(() =>
      setAwaited((current) =>
        current?.column === column ? { ...current, settled: true } : current,
      ),
    );
  };
  useEffect(() => {
    if (!focus) return;
    setFocus(null);
    if (focus.kind === "field") {
      first(fieldRefs.current.get(focus.column))?.focus();
      return;
    }
    const same = (focus.button === "up" ? upRefs : downRefs).current.get(
      focus.column,
    );
    const other = (focus.button === "up" ? downRefs : upRefs).current.get(
      focus.column,
    );
    (same?.getAttribute("aria-disabled") === "true" ? other : same)?.focus();
  }, [focus]);

  const free = fields.filter(
    (field) => !columns.some((column) => column.id === field.id),
  );
  const fieldOption = (field: RowsField, taken: boolean): ComboboxOption => ({
    value: field.id,
    label: field.personal
      ? t("personalOption", { name: field.name })
      : field.name,
    ...(taken ? { disabled: true, description: own("taken") } : {}),
  });
  // With the fields unknown nothing can be added, and there is no reason
  // to give but the source's own line (its load error).
  const addNote = !canAdd
    ? own("maxColumns")
    : free.length === 0 && fieldsKnown
      ? own("everyField")
      : null;
  const addable = canAdd && free.length > 0;

  return (
    <FieldGroup label={t("columns")} description={t("columnsHelp")}>
      <div className="flex min-w-0 flex-col gap-4">
        {columns.map((column, index) => {
          const field = fields.find((entry) => entry.id === column.id);
          const number = index + 1;
          const name = columnName(column, fields);
          const numeric =
            (field !== undefined && fieldFits("value", { type: field.type })) ||
            column.format !== undefined;
          const identity = identityOf(column);
          const key = columnFormatKey(widgetId, identity);
          const held = items.find((item) => item.key === key)?.text;
          return (
            <InspectorSection
              // By the column's field, its id in the binding: a section
              // moves with its column; a column given another field is
              // another section (its Field takes the focus back).
              key={column.id}
              title={name}
              description={t("columnNumber", { number })}
              actions={
                <div className="flex shrink-0 items-center gap-1">
                  <IconButton
                    ref={ref(upRefs.current, column.id)}
                    icon="arrow-up"
                    variant="ghost"
                    label={t("moveUp", { number })}
                    disabled={index === 0}
                    disabledReason={own("firstColumn")}
                    onClick={() => {
                      onMove(index, -1);
                      setFocus({
                        kind: "move",
                        column: column.id,
                        button: "up",
                      });
                    }}
                  />
                  <IconButton
                    ref={ref(downRefs.current, column.id)}
                    icon="arrow-down"
                    variant="ghost"
                    label={t("moveDown", { number })}
                    disabled={index === columns.length - 1}
                    disabledReason={own("lastColumn")}
                    onClick={() => {
                      onMove(index, 1);
                      setFocus({
                        kind: "move",
                        column: column.id,
                        button: "down",
                      });
                    }}
                  />
                  <IconButton
                    icon="close"
                    variant="ghost"
                    label={t("remove", { number })}
                    disabled={columns.length <= 1}
                    disabledReason={own("onlyColumn")}
                    onClick={() => {
                      // The next column, else the previous one.
                      const next = columns[index + 1] ?? columns[index - 1];
                      onRemove(index);
                      if (next) setFocus({ kind: "field", column: next.id });
                    }}
                  />
                </div>
              }
            >
              <div ref={ref(fieldRefs.current, column.id)}>
                <Field label={t("field")}>
                  <Combobox
                    value={column.id}
                    options={fields.map((entry) =>
                      fieldOption(
                        entry,
                        entry.id !== column.id &&
                          columns.some((other) => other.id === entry.id),
                      ),
                    )}
                    searchLabel={own("fieldSearch")}
                    emptyLabel={own("fieldEmpty")}
                    unavailableLabel={
                      fieldsKnown
                        ? t("missingField", { name: column.id })
                        : column.id
                    }
                    onValueChange={(next) => {
                      if (next === column.id) return;
                      const from = column.id;
                      onAsk?.(
                        () =>
                          first(fieldRefs.current.get(next)) ??
                          first(fieldRefs.current.get(from)),
                      );
                      await_(next, onField(index, next));
                    }}
                  />
                </Field>
              </div>
              <Field label={t("label")}>
                <Input
                  value={column.label ?? ""}
                  maxLength={60}
                  placeholder={t("labelPlaceholder", {
                    name: field?.name ?? column.id,
                  })}
                  onChange={(event) => onLabel(index, event.target.value)}
                />
              </Field>
              {numeric ? (
                <ColumnFormat
                  // A box per column; what it holds is the registry's, by the
                  // column object (an edit moves it, see followEditedColumn).
                  key={column.id}
                  widgetId={widgetId}
                  slideId={slideId}
                  name={name}
                  value={column.format ?? null}
                  inherited={field?.format}
                  boxId={columnCurrencyId(widgetId, column.id)}
                  formatKey={key}
                  identity={identity}
                  held={held}
                  onChange={(format) => onFormat(index, format)}
                />
              ) : null}
            </InspectorSection>
          );
        })}
        {addNote ? (
          <p className="m-0 text-[13px] leading-5 text-ink-muted">{addNote}</p>
        ) : addable ? (
          <div ref={addRef}>
            <Field label={t("add")}>
              <Combobox
                value={null}
                placeholder={own("addColumnPlaceholder")}
                options={free.map((field) => fieldOption(field, false))}
                searchLabel={own("fieldSearch")}
                emptyLabel={own("fieldEmpty")}
                onValueChange={(next) => {
                  onAsk?.(
                    () =>
                      first(fieldRefs.current.get(next)) ??
                      first(addRef.current),
                  );
                  await_(next, onAdd(next));
                }}
              />
            </Field>
          </div>
        ) : null}
      </div>
    </FieldGroup>
  );
}

/**
 * A column's own number format (#959, ADR 0032 §8) over the one its field
 * has ("As its measure or column"). A partial currency code is the
 * Studio's unfinished text, as a measure's (Task 15): the registry is its
 * one source, Save refuses while it is held, its issue leads to the box.
 * Inside the column's section, its fieldset is "{column}: number format"
 * and its list "Format", so neither is said twice.
 */
function ColumnFormat({
  widgetId,
  slideId,
  name,
  value,
  inherited,
  boxId,
  formatKey,
  identity,
  held,
  onChange,
}: {
  widgetId: string;
  slideId: string | null;
  name: string;
  value: FieldFormat | null;
  inherited: FieldFormat | undefined;
  boxId: string;
  formatKey: string;
  identity: ValueIdentity;
  held: string | undefined;
  onChange: (format: FieldFormat | null) => void;
}) {
  const t = useT("data.dashboard"),
    data = useT("data"),
    own = useT("studio.fields.rows");
  const registry = useUnfinishedRegistry();
  return (
    <FormatField
      groupLabel={own("formatOf", { name })}
      value={value}
      noneLabel={
        inherited
          ? t("inheritedFormat", {
              format: data(
                `fieldFormat.kinds.${formatChoice(inherited) || "number"}`,
              ),
            })
          : t("defaultFormat")
      }
      currencyId={boxId}
      {...(registry ? { text: held ?? null } : {})}
      onChange={(format) => {
        // Another kind has no code: nothing is left unfinished.
        if (format?.kind !== "currency") registry?.clear(formatKey);
        onChange(format);
      }}
      onTextChange={(text, format) => {
        if (!registry) return;
        if (format !== null) registry.clear(formatKey);
        else
          registry.set({
            key: formatKey,
            widgetId,
            slideId,
            tab: "data",
            fieldId: boxId,
            text,
            label: own("currencyOf", { name }),
            live: (widget) => columnCurrencyBox(widget, identity),
          });
      }}
    />
  );
}
