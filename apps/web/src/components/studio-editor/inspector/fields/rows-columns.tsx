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
import type { UnfinishedText } from "../../session/unfinished-texts";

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
 * The registry key of a column's partial currency code: by the column's
 * field, which is the column's identity in its binding (a field is a
 * column once; sort and confirmations name it so too). Its heading, its
 * place and its format's other parts may change; the code stays with it.
 */
export function columnFormatKey(widgetId: string, columnId: string): string {
  return `field:${widgetId}:column:${columnId}:format`;
}

/** The id of a column's currency box (an issue leads to it). */
export function columnCurrencyId(widgetId: string, columnId: string): string {
  return `rows-currency-${widgetId}-${columnId}`;
}

/**
 * Whether a rows widget still shows the currency box of the column of
 * `columnId`: it has that column and its format is an amount of money.
 * A column removed, its field changed, or its format another kind holds
 * nothing up (the registry's entry is dormant; Undo brings it back).
 */
export function columnCurrencyShown(
  widget: unknown,
  columnId: string,
): boolean {
  const rows = widget as {
    type?: string;
    binding?: {
      columns?: readonly { id: string; format?: { kind?: string } }[];
    };
  };
  return (
    rows.type === "rows" &&
    (rows.binding?.columns ?? []).some(
      (column) => column.id === columnId && column.format?.kind === "currency",
    )
  );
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
  | { kind: "field"; index: number }
  | { kind: "move"; index: number; button: "up" | "down" }
  | { kind: "add" };

export function RowsColumns({
  widgetId,
  slideId,
  columns,
  fields,
  canAdd,
  onField,
  onAdd,
  onLabel,
  onFormat,
  onMove,
  onRemove,
}: {
  widgetId: string;
  /** Where the widget's held texts sit. */
  slideId: string | null;
  columns: readonly RowsWidgetColumn[];
  /** The source's fields a column can show. */
  fields: readonly RowsField[];
  /** Whether another column may be added (at most 8). */
  canAdd: boolean;
  /** The column at `index` shows another field (checked first). */
  onField: (index: number, fieldId: string) => void;
  /** A new last column of `fieldId` (checked first). */
  onAdd: (fieldId: string) => void;
  onLabel: (index: number, label: string) => void;
  onFormat: (index: number, format: FieldFormat | null) => void;
  onMove: (index: number, by: -1 | 1) => void;
  onRemove: (index: number) => void;
}) {
  const t = useT("data.dashboard.rows");
  const own = useT("studio.fields.rows");
  const registry = useUnfinishedRegistry();
  const items = useSyncExternalStore(
    registry?.subscribe ?? subscribeNone,
    () => registry?.items ?? noItems,
    () => noItems,
  );

  const fieldRefs = useRef(new Map<number, HTMLElement>());
  const upRefs = useRef(new Map<number, HTMLElement>());
  const downRefs = useRef(new Map<number, HTMLElement>());
  const addRef = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  // A column being added: its field takes the focus once it is there
  // (after the server's check and, for a personal field, the question).
  const [adding, setAdding] = useState<string | null>(null);
  const added =
    adding === null ? -1 : columns.findIndex((c) => c.id === adding);
  if (adding !== null && added >= 0) {
    setAdding(null);
    setFocus({ kind: "field", index: added });
  }
  useEffect(() => {
    if (!focus) return;
    setFocus(null);
    if (focus.kind === "add") {
      focusables(addRef.current)[0]?.focus();
      return;
    }
    if (focus.kind === "field") {
      focusables(fieldRefs.current.get(focus.index) ?? null)[0]?.focus();
      return;
    }
    const same = (focus.button === "up" ? upRefs : downRefs).current.get(
      focus.index,
    );
    const other = (focus.button === "up" ? downRefs : upRefs).current.get(
      focus.index,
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
  const addNote = !canAdd
    ? own("maxColumns")
    : free.length === 0
      ? own("everyField")
      : null;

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
          const key = columnFormatKey(widgetId, column.id);
          const held = items.find((item) => item.key === key)?.text;
          const boxId = columnCurrencyId(widgetId, column.id);
          return (
            <InspectorSection
              // By place: a column's section stays where it is while its
              // field changes; a move swaps what two places show.
              key={index}
              title={name}
              description={t("columnNumber", { number })}
              actions={
                <div className="flex shrink-0 items-center gap-1">
                  <IconButton
                    ref={(element) => {
                      if (element) upRefs.current.set(index, element);
                      else upRefs.current.delete(index);
                    }}
                    icon="arrow-up"
                    variant="ghost"
                    label={t("moveUp", { number })}
                    disabled={index === 0}
                    disabledReason={own("firstColumn")}
                    onClick={() => {
                      onMove(index, -1);
                      setFocus({
                        kind: "move",
                        index: index - 1,
                        button: "up",
                      });
                    }}
                  />
                  <IconButton
                    ref={(element) => {
                      if (element) downRefs.current.set(index, element);
                      else downRefs.current.delete(index);
                    }}
                    icon="arrow-down"
                    variant="ghost"
                    label={t("moveDown", { number })}
                    disabled={index === columns.length - 1}
                    disabledReason={own("lastColumn")}
                    onClick={() => {
                      onMove(index, 1);
                      setFocus({
                        kind: "move",
                        index: index + 1,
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
                      onRemove(index);
                      // The next column now has this place; the last
                      // one's previous column has the one before.
                      setFocus({
                        kind: "field",
                        index: index < columns.length - 1 ? index : index - 1,
                      });
                    }}
                  />
                </div>
              }
            >
              <div
                ref={(element) => {
                  if (element) fieldRefs.current.set(index, element);
                  else fieldRefs.current.delete(index);
                }}
              >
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
                    unavailableLabel={t("missingField", { name: column.id })}
                    onValueChange={(next) => {
                      if (next === column.id) return;
                      // A field shown anew starts without a held code.
                      registry?.clear(columnFormatKey(widgetId, next));
                      onField(index, next);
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
                  // A column of another field gets a box of its own.
                  key={column.id}
                  widgetId={widgetId}
                  slideId={slideId}
                  name={name}
                  value={column.format ?? null}
                  inherited={field?.format}
                  boxId={boxId}
                  formatKey={key}
                  columnId={column.id}
                  held={held}
                  onChange={(format) => onFormat(index, format)}
                />
              ) : null}
            </InspectorSection>
          );
        })}
        <div ref={addRef}>
          {addNote ? (
            <p className="m-0 text-[13px] leading-5 text-ink-muted">
              {addNote}
            </p>
          ) : (
            <Field label={t("add")}>
              <Combobox
                value={null}
                placeholder={own("addColumnPlaceholder")}
                options={free.map((field) => fieldOption(field, false))}
                searchLabel={own("fieldSearch")}
                emptyLabel={own("fieldEmpty")}
                onValueChange={(next) => {
                  registry?.clear(columnFormatKey(widgetId, next));
                  setAdding(next);
                  onAdd(next);
                }}
              />
            </Field>
          )}
        </div>
      </div>
    </FieldGroup>
  );
}

/**
 * A column's own number format (#959, ADR 0032 §8) over the one its field
 * has ("As its measure or column"). A partial currency code is the
 * Studio's unfinished text, as a measure's (Task 15): the registry is its
 * one source, Save refuses while it is held, its issue leads to the box.
 */
function ColumnFormat({
  widgetId,
  slideId,
  name,
  value,
  inherited,
  boxId,
  formatKey,
  columnId,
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
  columnId: string;
  held: string | undefined;
  onChange: (format: FieldFormat | null) => void;
}) {
  const t = useT("data.dashboard"),
    data = useT("data"),
    own = useT("studio.fields.rows");
  const registry = useUnfinishedRegistry();
  return (
    <FormatField
      label={t("numberFormats")}
      groupLabel={t("numberFormats")}
      description={t("numberFormatsHelp")}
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
            live: (widget) => columnCurrencyShown(widget, columnId),
          });
      }}
    />
  );
}
