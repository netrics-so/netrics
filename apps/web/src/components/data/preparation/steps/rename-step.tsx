"use client";
import type { DataField } from "@netrics/domain";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { ColumnSelect } from "../../fields";
import type { StepFormState } from "./step-state";

/** A rename step: columns and their new names. */
export function RenameStep({
  state: { renames, setRenames },
  fields,
  t,
}: {
  state: StepFormState;
  fields: DataField[];
  t: WebTranslator<"data">;
}) {
  return (
    <div className="data-aggregations">
      {renames.map((rename, index) => (
        <div className="data-aggregation" key={index}>
          <ColumnSelect
            label={t("field")}
            fields={fields}
            value={rename.fieldId}
            onChange={(fieldId) =>
              setRenames((list) =>
                list.map((item, at) =>
                  at === index ? { ...item, fieldId } : item,
                ),
              )
            }
          />
          <label className="field">
            {t("newName")}
            <input
              required
              maxLength={100}
              value={rename.name}
              onChange={(event) =>
                setRenames((list) =>
                  list.map((item, at) =>
                    at === index ? { ...item, name: event.target.value } : item,
                  ),
                )
              }
            />
          </label>
          {renames.length > 1 ? (
            <button
              type="button"
              onClick={() =>
                setRenames((list) => list.filter((_, at) => at !== index))
              }
            >
              {t("remove")}
            </button>
          ) : null}
        </div>
      ))}
      <button
        type="button"
        disabled={renames.length >= fields.length}
        onClick={() =>
          setRenames((list) => [
            ...list,
            {
              fieldId:
                fields.find(
                  (field) => !list.some((item) => item.fieldId === field.id),
                )?.id ?? "",
              name: "",
            },
          ])
        }
      >
        {t("addRename")}
      </button>
    </div>
  );
}
