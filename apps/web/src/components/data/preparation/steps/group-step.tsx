"use client";
import type { DataField } from "@netrics/domain";
import { newDataId } from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { AggregateFields } from "../../fields";
import type { StepFormState } from "./step-state";

/** A group step's aggregates, each with its filter. */
export function GroupStep({
  state: { aggregates, setAggregates, aggregateFilters, setAggregateFilters },
  fields,
  t,
}: {
  state: StepFormState;
  fields: DataField[];
  t: WebTranslator<"data">;
}) {
  return (
    <div className="data-aggregations">
      {aggregates.map((aggregate, index) => (
        <div className="data-aggregation" key={aggregate.id}>
          <AggregateFields
            fields={fields}
            value={aggregate}
            onChange={(next) =>
              setAggregates((list) =>
                list.map((a) => (a.id === aggregate.id ? next : a)),
              )
            }
          />
          <label className="field">
            {t("aggregateFilter")}
            <textarea
              rows={2}
              maxLength={10000}
              value={aggregateFilters[aggregate.id] ?? ""}
              onChange={(event) =>
                setAggregateFilters((current) => ({
                  ...current,
                  [aggregate.id]: event.target.value,
                }))
              }
              placeholder={t("formulaPlaceholder")}
            />
          </label>
          {index ? (
            <button
              type="button"
              onClick={() =>
                setAggregates((list) =>
                  list.filter((a) => a.id !== aggregate.id),
                )
              }
            >
              {t("remove")}
            </button>
          ) : null}
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          setAggregates((list) => [
            ...list,
            { id: newDataId(), name: t("count"), op: "count" },
          ])
        }
      >
        {t("addAggregate")}
      </button>
    </div>
  );
}
