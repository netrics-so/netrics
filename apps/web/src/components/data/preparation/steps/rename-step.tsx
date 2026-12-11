"use client";
import type { DataField } from "@netrics/domain";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { ColumnSelect } from "../../fields";
import { AddRowButton, RepeatRow } from "./repeat-row";
import type { StepFormState } from "./step-state";

/** A rename step: columns and their new names. */
export function RenameStep({
  state: { renames, setRenames, fieldErrors },
  fields,
  t,
}: {
  state: StepFormState;
  fields: DataField[];
  t: WebTranslator<"data">;
}) {
  const change = (index: number, next: Partial<(typeof renames)[number]>) =>
    setRenames((list) =>
      list.map((item, at) => (at === index ? { ...item, ...next } : item)),
    );
  return (
    <>
      {renames.map((rename, index) => (
        <RepeatRow
          key={index}
          label={t("stepForm.renameRow", { number: index + 1 })}
          onRemove={
            renames.length > 1
              ? () => setRenames((list) => list.filter((_, at) => at !== index))
              : undefined
          }
          t={t}
        >
          <div className="grid min-w-0 gap-4 phone:grid-cols-2">
            <ColumnSelect
              label={t("field")}
              fields={fields}
              value={rename.fieldId}
              onChange={(fieldId) => change(index, { fieldId })}
              error={fieldErrors[`renameField:${index}`]}
              searchable
            />
            <Field label={t("newName")} error={fieldErrors[`rename:${index}`]}>
              <Input
                maxLength={100}
                autoComplete="off"
                value={rename.name}
                onChange={(event) =>
                  change(index, { name: event.target.value })
                }
              />
            </Field>
          </div>
        </RepeatRow>
      ))}
      <AddRowButton
        disabled={renames.length >= fields.length}
        disabledReason={t("stepForm.allRenamed")}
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
      </AddRowButton>
    </>
  );
}
