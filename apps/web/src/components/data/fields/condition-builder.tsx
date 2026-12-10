"use client";
import { useState, type ReactNode } from "react";
import {
  reconcileComparison,
  type DataField,
  type DataLiteral,
  type DataType,
  type VisualComparison,
  type VisualComparisonOperator,
  type VisualCondition,
  type VisualGroup,
} from "@netrics/domain";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Select, type SelectOption } from "@netrics/ui/components/select";
import type { BuilderChoices } from "@/lib/builder-choices";
import { useLocale, useT } from "@/lib/i18n/client";
import { rowDisplayType } from "@/lib/literal-input";
import { emptyLiteral, ListField, LiteralField } from "./literal-field";

// The legacy builder stays for the legacy ExpressionEditor (Studio).
export { emptyComparison, type BuilderNoun } from "../condition-builder";
import { emptyComparison, type BuilderNoun } from "../condition-builder";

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

/** The item type of a list literal whose column is missing: read from its items. */
function listItemType(literal: DataLiteral | undefined): DataType {
  const first: unknown = Array.isArray(literal?.value)
    ? (literal.value as unknown[])[0]
    : undefined;
  return typeof first === "number"
    ? "number"
    : typeof first === "boolean"
      ? "boolean"
      : "string";
}

/** A boolean value starts as false (shown by the switch) rather than empty. */
function withDefaultRight(
  row: VisualComparison,
  choices: BuilderChoices,
): VisualComparison {
  const field = choices.field(row.fieldId);
  if (
    row.right ||
    !field ||
    field.type !== "boolean" ||
    row.operator === "is_null" ||
    row.operator === "in"
  )
    return row;
  return {
    ...row,
    right: { kind: "literal", literal: emptyLiteral("boolean") },
  };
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
}: {
  row: VisualComparison;
  number: number;
  choices: BuilderChoices;
  noun: BuilderNoun;
  invalidFieldId?: string;
  nested: boolean;
  onChange: (row: VisualComparison) => void;
  onRemove: () => void;
}) {
  const t = useT("data"),
    locale = useLocale();
  const field = choices.field(row.fieldId);
  const offered = field ? choices.operators(field) : [];
  const operators: VisualComparisonOperator[] = offered.includes(row.operator)
    ? offered
    : [row.operator, ...offered];
  const rightFields =
    field && row.operator !== "in" && row.operator !== "is_null"
      ? choices.rightFields(field, row.operator)
      : [];
  const right = row.right;
  const literal = right?.kind === "literal" ? right.literal : undefined;
  // Decided when the row opens (or its column or operator changes), then
  // kept while the value is typed.
  const [display, setDisplay] = useState<
    { key: string; type: DataType } | undefined
  >();
  const displayKey = [
    row.fieldId,
    row.operator,
    right?.kind ?? "",
    literal ? "literal" : "",
  ].join("\u0000");
  const shown = field
    ? rowDisplayType(display, field.type, literal, locale, displayKey)
    : undefined;
  if (shown && shown !== display) setDisplay(shown);
  const literalType: DataType | null = field
    ? field.type === "json"
      ? null
      : row.operator === "in"
        ? field.type
        : shown!.type
    : row.operator === "in"
      ? listItemType(literal)
      : (literal?.type ?? null);
  const reconcile = (next: VisualComparison) =>
    onChange(
      withDefaultRight(reconcileComparison(next, choices.fields), choices),
    );
  const invalid = !!invalidFieldId && invalidFieldId === row.fieldId;
  const offerColumn = rightFields.length > 0 || right?.kind === "field";
  return (
    <BuilderRow label={t("builder.condition", { number })} nested={nested}>
      <div className="grid min-w-0 gap-3 phone:grid-cols-2">
        <Field label={t(`builder.${noun}`)}>
          <Select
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
            <Field label={t("builder.otherColumn")}>
              <Select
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
        <Button variant="ghost" size="small" icon="trash" onClick={onRemove}>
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

/** Condition rows joined by all/any, with one level of groups. */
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
  const setItem = (
    index: number,
    item: VisualComparison | VisualGroup | null,
  ) =>
    onChange({
      ...condition,
      items:
        item === null
          ? condition.items.filter((_, i) => i !== index)
          : condition.items.map((current, i) => (i === index ? item : current)),
    });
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
              key={index}
              row={item}
              number={++rowNumber}
              choices={choices}
              noun={noun}
              invalidFieldId={invalidFieldId}
              nested={false}
              onChange={(row) => setItem(index, row)}
              onRemove={() => setItem(index, null)}
            />
          );
        const group = item;
        const setRow = (rowIndex: number, row: VisualComparison | null) => {
          const rows =
            row === null
              ? group.rows.filter((_, i) => i !== rowIndex)
              : group.rows.map((current, i) =>
                  i === rowIndex ? row : current,
                );
          setItem(index, rows.length ? { ...group, rows } : null);
        };
        return (
          <BuilderRow
            key={index}
            label={t("builder.group", { number: ++groupNumber })}
          >
            <JoinSelect
              value={group.join}
              onChange={(join) => setItem(index, { ...group, join })}
            />
            {group.rows.map((row, rowIndex) => (
              <ComparisonRow
                key={rowIndex}
                row={row}
                number={++rowNumber}
                choices={choices}
                noun={noun}
                invalidFieldId={invalidFieldId}
                nested
                onChange={(next) => setRow(rowIndex, next)}
                onRemove={() => setRow(rowIndex, null)}
              />
            ))}
            <Actions>
              <Button
                variant="secondary"
                size="small"
                icon="plus"
                onClick={() =>
                  setItem(index, {
                    ...group,
                    rows: [...group.rows, emptyComparison()],
                  })
                }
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
                variant="ghost"
                size="small"
                icon="trash"
                onClick={() => setItem(index, null)}
              >
                {t("builder.remove")}
              </Button>
            </Actions>
          </BuilderRow>
        );
      })}
      <Actions>
        <Button
          variant="secondary"
          size="small"
          icon="plus"
          onClick={() =>
            onChange({
              ...condition,
              items: [...condition.items, emptyComparison()],
            })
          }
        >
          {t("builder.addCondition")}
        </Button>
        <Button
          variant="secondary"
          size="small"
          icon="plus"
          onClick={() =>
            onChange({
              ...condition,
              items: [
                ...condition.items,
                {
                  kind: "group",
                  join: condition.join === "and" ? "or" : "and",
                  rows: [emptyComparison()],
                },
              ],
            })
          }
        >
          {t("builder.addGroup")}
        </Button>
      </Actions>
    </div>
  );
}
