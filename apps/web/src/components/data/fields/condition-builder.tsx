"use client";
import { useState, type ReactNode } from "react";
import type {
  DataField,
  VisualComparison,
  VisualComparisonOperator,
  VisualCondition,
  VisualGroup,
} from "@netrics/domain";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Select, type SelectOption } from "@netrics/ui/components/select";
import type { BuilderChoices } from "@/lib/builder-choices";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  comparisonRowView,
  emptyComparison,
  reconciledRow,
  withDefaultRight,
  type BuilderNoun,
  type RowDisplay,
} from "../lib/builder-logic";
import { ColumnPicker } from "../fields";
import { useShowIncomplete } from "./incomplete";
import { ListField, LiteralField } from "./literal-field";
import { useListKeys, useRemoveFocus } from "./removable";

export { emptyComparison, type BuilderNoun } from "../lib/builder-logic";

type T = ReturnType<typeof useT>;

/**
 * The options of a column Select: the offered fields, plus the chosen one
 * if it is not offered (named, or "Missing column …").
 */
export function fieldOptions(
  t: T,
  fields: readonly DataField[],
  value: string,
  all: readonly DataField[] = fields,
): SelectOption[] {
  const chosen = all.find((field) => field.id === value);
  return [
    ...(value && !fields.some((field) => field.id === value)
      ? [
          {
            value,
            label: chosen ? chosen.name : t("builder.missing", { id: value }),
          },
        ]
      : []),
    ...fields.map((field) => ({ value: field.id, label: field.name })),
  ];
}

/** A builder row: a quiet bordered box, named by `label` (a group). */
export function BuilderRow({
  label,
  children,
  nested = false,
}: {
  label: string;
  children: ReactNode;
  /** Inside a group: on the surface, not the subtle ground. */
  nested?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="builder-row"
      className={
        nested
          ? "grid min-w-0 gap-3 rounded-card border border-line-soft bg-surface p-3 phone:p-4"
          : "grid min-w-0 gap-3 rounded-card border border-line-soft bg-subtle p-3 phone:p-4"
      }
    >
      {children}
    </div>
  );
}

function ComparisonRow({
  row,
  number,
  choices,
  noun,
  invalidFieldId,
  nested,
  onChange,
  onRemove,
  removeProps,
}: {
  row: VisualComparison;
  number: number;
  choices: BuilderChoices;
  noun: BuilderNoun;
  invalidFieldId?: string;
  nested: boolean;
  onChange: (row: VisualComparison) => void;
  onRemove: () => void;
  /** Marks the remove button for the focus after a removal. */
  removeProps: Record<string, string>;
}) {
  const t = useT("data"),
    locale = useLocale();
  // Decided when the row opens (or its column or operator changes), then
  // kept while the value is typed.
  const [display, setDisplay] = useState<RowDisplay>();
  const {
    field,
    operators,
    rightFields,
    right,
    literal,
    display: shown,
    literalType,
    offerColumn,
  } = comparisonRowView(row, choices, display, locale);
  if (shown && shown !== display) setDisplay(shown);
  const reconcile = (next: VisualComparison) =>
    onChange(reconciledRow(next, choices));
  const invalid = !!invalidFieldId && invalidFieldId === row.fieldId;
  // After an apply found the rows incomplete: empty pickers say so.
  const incomplete = useShowIncomplete();
  const noColumn = incomplete && !row.fieldId;
  return (
    <BuilderRow label={t("builder.condition", { number })} nested={nested}>
      <div className="grid min-w-0 gap-3 phone:grid-cols-2">
        <Field
          label={t(`builder.${noun}`)}
          error={noColumn ? t("stepForm.chooseColumn") : undefined}
        >
          {/* Searchable from 13 columns on, as every column picker. */}
          <ColumnPicker
            columns={choices.fields.length}
            value={row.fieldId || null}
            placeholder={t("choose")}
            aria-invalid={invalid || undefined}
            options={fieldOptions(
              t,
              choices.comparable(),
              row.fieldId,
              choices.fields,
            )}
            onValueChange={(fieldId) => reconcile({ ...row, fieldId })}
          />
        </Field>
        <Field label={t("builder.operator")}>
          <Select
            value={row.operator}
            disabled={!row.fieldId}
            options={operators.map((operator) => ({
              value: operator,
              label: t(`builder.operators.${operator}`),
            }))}
            onValueChange={(operator) =>
              reconcile({
                ...row,
                operator: operator as VisualComparisonOperator,
              })
            }
          />
        </Field>
      </div>
      <Checkbox
        label={t("builder.negated")}
        checked={row.negated}
        onCheckedChange={(negated) => onChange({ ...row, negated })}
      />
      {row.operator === "is_null" || !row.fieldId ? null : (
        <>
          {offerColumn && row.operator !== "in" ? (
            <SegmentedControl
              label={t("builder.compareWith")}
              value={right?.kind === "field" ? "field" : "literal"}
              options={[
                { value: "literal", label: t("builder.value") },
                { value: "field", label: t("builder.otherColumn") },
              ]}
              onValueChange={(kind) =>
                onChange(
                  kind === "field"
                    ? { ...row, right: { kind: "field", fieldId: "" } }
                    : withDefaultRight({ ...row, right: undefined }, choices),
                )
              }
            />
          ) : null}
          {right?.kind === "field" ? (
            <Field
              label={t("builder.otherColumn")}
              error={
                incomplete && !right.fieldId
                  ? t("stepForm.chooseColumn")
                  : undefined
              }
            >
              <ColumnPicker
                columns={choices.fields.length}
                value={right.fieldId || null}
                placeholder={t("choose")}
                options={fieldOptions(
                  t,
                  rightFields,
                  right.fieldId,
                  choices.fields,
                )}
                onValueChange={(fieldId) =>
                  onChange({ ...row, right: { kind: "field", fieldId } })
                }
              />
            </Field>
          ) : literalType === null ? null : row.operator === "in" ? (
            <ListField
              label={t("builder.literal")}
              type={literalType}
              literal={literal}
              invalid={invalid}
              onChange={(next) =>
                onChange({ ...row, right: { kind: "literal", literal: next } })
              }
            />
          ) : (
            <LiteralField
              label={t("builder.literal")}
              type={literalType}
              literal={literal}
              invalid={invalid}
              currency={
                field?.unit === "currency" || literal?.currency !== undefined
              }
              onChange={(next) =>
                onChange({ ...row, right: { kind: "literal", literal: next } })
              }
            />
          )}
        </>
      )}
      <Actions align="end">
        <Button
          {...removeProps}
          variant="ghost"
          size="small"
          icon="trash"
          onClick={onRemove}
        >
          {t("builder.remove")}
        </Button>
      </Actions>
    </BuilderRow>
  );
}

function JoinSelect({
  value,
  onChange,
}: {
  value: "and" | "or";
  onChange: (join: "and" | "or") => void;
}) {
  const t = useT("data");
  return (
    <Field label={t("builder.join")}>
      <Select
        value={value}
        options={[
          { value: "and", label: t("builder.all") },
          { value: "or", label: t("builder.any") },
        ]}
        onValueChange={(join) => onChange(join as "and" | "or")}
      />
    </Field>
  );
}

/** One group: its join, its rows and its actions. */
function GroupBlock({
  group,
  number,
  firstRow,
  choices,
  noun,
  invalidFieldId,
  onChange,
  onRemove,
  removeProps,
}: {
  group: VisualGroup;
  number: number;
  /** The number of its first row among all rows. */
  firstRow: number;
  choices: BuilderChoices;
  noun: BuilderNoun;
  invalidFieldId?: string;
  onChange: (group: VisualGroup) => void;
  /** Removes the group (also when its last row goes). */
  onRemove: () => void;
  removeProps: Record<string, string>;
}) {
  const t = useT("data");
  const keys = useListKeys(group.rows.length);
  const focus = useRemoveFocus();
  const setRow = (rowIndex: number, row: VisualComparison) =>
    onChange({
      ...group,
      rows: group.rows.map((current, i) => (i === rowIndex ? row : current)),
    });
  const removeRow = (rowIndex: number) => {
    if (group.rows.length === 1) return onRemove();
    keys.removed(rowIndex);
    focus.removing(rowIndex);
    onChange({ ...group, rows: group.rows.filter((_, i) => i !== rowIndex) });
  };
  return (
    <BuilderRow label={t("builder.group", { number })}>
      <JoinSelect
        value={group.join}
        onChange={(join) => onChange({ ...group, join })}
      />
      {group.rows.map((row, rowIndex) => (
        <ComparisonRow
          key={keys.keys[rowIndex]}
          row={row}
          number={firstRow + rowIndex}
          choices={choices}
          noun={noun}
          invalidFieldId={invalidFieldId}
          nested
          onChange={(next) => setRow(rowIndex, next)}
          onRemove={() => removeRow(rowIndex)}
          removeProps={focus.removeProps}
        />
      ))}
      <Actions>
        <Button
          {...focus.addProps}
          variant="secondary"
          size="small"
          icon="plus"
          onClick={() => {
            keys.added();
            onChange({ ...group, rows: [...group.rows, emptyComparison()] });
          }}
        >
          {t("builder.addCondition")}
        </Button>
        <Button
          variant="secondary"
          size="small"
          icon="plus"
          disabled
          disabledReason={t("builder.groupDepth")}
        >
          {t("builder.addGroup")}
        </Button>
        <Button
          {...removeProps}
          variant="ghost"
          size="small"
          icon="trash"
          onClick={onRemove}
        >
          {t("builder.remove")}
        </Button>
      </Actions>
    </BuilderRow>
  );
}

/**
 * Condition rows joined by all/any, with one level of groups. Rows keep
 * their key when another is removed, and a removal moves the focus to
 * the next item's remove button, else the previous one's, else "Add
 * condition".
 */
export function ConditionBuilder({
  condition,
  choices,
  noun = "column",
  invalidFieldId,
  onChange,
}: {
  condition: VisualCondition;
  choices: BuilderChoices;
  noun?: BuilderNoun;
  invalidFieldId?: string;
  onChange: (condition: VisualCondition) => void;
}) {
  const t = useT("data");
  const keys = useListKeys(condition.items.length);
  const focus = useRemoveFocus();
  const setItem = (index: number, item: VisualComparison | VisualGroup) =>
    onChange({
      ...condition,
      items: condition.items.map((current, i) =>
        i === index ? item : current,
      ),
    });
  const removeItem = (index: number) => {
    keys.removed(index);
    focus.removing(index);
    onChange({
      ...condition,
      items: condition.items.filter((_, i) => i !== index),
    });
  };
  const add = (item: VisualComparison | VisualGroup) => {
    keys.added();
    onChange({ ...condition, items: [...condition.items, item] });
  };
  let rowNumber = 0,
    groupNumber = 0;
  return (
    <div data-slot="condition-builder" className="grid min-w-0 gap-3">
      <JoinSelect
        value={condition.join}
        onChange={(join) => onChange({ ...condition, join })}
      />
      {condition.items.map((item, index) => {
        if (item.kind === "comparison")
          return (
            <ComparisonRow
              key={keys.keys[index]}
              row={item}
              number={++rowNumber}
              choices={choices}
              noun={noun}
              invalidFieldId={invalidFieldId}
              nested={false}
              onChange={(row) => setItem(index, row)}
              onRemove={() => removeItem(index)}
              removeProps={focus.removeProps}
            />
          );
        const firstRow = rowNumber + 1;
        rowNumber += item.rows.length;
        return (
          <GroupBlock
            key={keys.keys[index]}
            group={item}
            number={++groupNumber}
            firstRow={firstRow}
            choices={choices}
            noun={noun}
            invalidFieldId={invalidFieldId}
            onChange={(group) => setItem(index, group)}
            onRemove={() => removeItem(index)}
            removeProps={focus.removeProps}
          />
        );
      })}
      <Actions>
        <Button
          {...focus.addProps}
          variant="secondary"
          size="small"
          icon="plus"
          onClick={() => add(emptyComparison())}
        >
          {t("builder.addCondition")}
        </Button>
        <Button
          variant="secondary"
          size="small"
          icon="plus"
          onClick={() =>
            add({
              kind: "group",
              join: condition.join === "and" ? "or" : "and",
              rows: [emptyComparison()],
            })
          }
        >
          {t("builder.addGroup")}
        </Button>
      </Actions>
    </div>
  );
}
