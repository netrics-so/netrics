"use client";
import type { DataField } from "@netrics/domain";
import { Field } from "@netrics/ui/components/field";
import { Textarea } from "@netrics/ui/components/textarea";
import { newDataId } from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { AggregateFields } from "../../fields/aggregate-fields";
import { AddRowButton, RepeatRow, useRepeatRows } from "./repeat-row";
import type { StepFormState } from "./step-state";

/** A group step's aggregates, each with its filter. */
export function GroupStep({
  state: {
    aggregates,
    setAggregates,
    aggregateFilters,
    setAggregateFilters,
    fieldErrors,
  },
  fields,
  t,
}: {
  state: StepFormState;
  fields: DataField[];
  t: WebTranslator<"data">;
}) {
  const rows = useRepeatRows(aggregates.length);
  return (
    <>
      {aggregates.map((aggregate, index) => (
        <RepeatRow
          key={aggregate.id}
          label={t("stepForm.aggregateRow", { number: index + 1 })}
          removeProps={rows.removeProps}
          onRemove={
            index
              ? () =>
                  rows.remove(index, () =>
                    setAggregates((list) =>
                      list.filter((a) => a.id !== aggregate.id),
                    ),
                  )
              : undefined
          }
          t={t}
        >
          <AggregateFields
            fields={fields}
            value={aggregate}
            onChange={(next) =>
              setAggregates((list) =>
                list.map((a) => (a.id === aggregate.id ? next : a)),
              )
            }
          />
          <Field
            label={t("aggregateFilter")}
            error={fieldErrors[`filter:${aggregate.id}`]}
          >
            <Textarea
              rows={2}
              maxLength={10000}
              value={aggregateFilters[aggregate.id] ?? ""}
              placeholder={t("formulaPlaceholder")}
              onChange={(event) =>
                setAggregateFilters((current) => ({
                  ...current,
                  [aggregate.id]: event.target.value,
                }))
              }
            />
          </Field>
        </RepeatRow>
      ))}
      <AddRowButton
        addProps={rows.addProps}
        onClick={() =>
          rows.add(() =>
            setAggregates((list) => [
              ...list,
              { id: newDataId(), name: t("count"), op: "count" },
            ]),
          )
        }
      >
        {t("addAggregate")}
      </AddRowButton>
    </>
  );
}
