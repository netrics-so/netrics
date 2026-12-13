"use client";
import { useId, useRef } from "react";
import { DATA_TYPES, type DataField, type DataType } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { StatusChip } from "@netrics/ui/components/status-chip";
import {
  referenceTypeAllowed,
  referenceTypeConstraint,
} from "@/lib/reference-fields";
import { InferenceHint } from "../inference-hint";
import { FieldFlyout } from "./field-flyout";
import type { ReferenceEditorController } from "./use-reference-editor";

type Row = { field: DataField; index: number };

/**
 * The left pane: the table's name, its fields as a table (name, the key
 * mark, the type as a Select; a menu to edit, key or remove a field;
 * what a paste read under a pasted column), and how long its data is
 * kept. Add field opens the field's flyout.
 */
export function ReferenceFields({
  editor,
}: {
  editor: Pick<
    ReferenceEditorController,
    | "t"
    | "title"
    | "initial"
    | "name"
    | "setName"
    | "nameError"
    | "nameInput"
    | "fields"
    | "rows"
    | "keyFields"
    | "maxKeyFields"
    | "retention"
    | "setRetention"
    | "days"
    | "setDays"
    | "daysError"
    | "daysInput"
    | "busy"
    | "pasted"
    | "pastedFailures"
    | "readingQuestions"
    | "chooseReading"
    | "fieldFlyout"
    | "setFieldFlyout"
    | "setItemDirty"
    | "applyFields"
    | "changeType"
    | "removeField"
    | "makeKey"
    | "addToKey"
    | "removeFromKey"
  >;
}) {
  const { t, fields, keyFields, pasted } = editor;
  const headingId = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const rows: Row[] = fields.map((field, index) => ({ field, index }));
  const isKey = (id: string) => keyFields.includes(id);
  /** Why a field cannot be removed, or nothing. */
  const removeBlocked = (field: DataField) => {
    const amount = fields.find(
      (candidate) => candidate.currencyField === field.id,
    );
    return fields.length === 1
      ? t("referenceEditor.lastField")
      : isKey(field.id) && keyFields.length === 1
        ? t("referenceEditor.onlyKey")
        : amount
          ? t("referenceEditor.currencyInUse", { name: amount.name })
          : undefined;
  };
  const keyBlocked = (field: DataField) =>
    field.type === "json" ? t("referenceEditor.jsonKey") : undefined;
  const columns: DataTableColumn<Row>[] = [
    {
      id: "name",
      header: t("referenceEditor.fieldColumn"),
      role: "primary",
      cell: ({ field }) => (
        <DataTableName title={field.name} description={field.unit} />
      ),
    },
    {
      id: "key",
      header: t("referenceEditor.key"),
      role: "status",
      cell: ({ field }) =>
        isKey(field.id) ? (
          <StatusChip tone="neutral">{t("referenceEditor.key")}</StatusChip>
        ) : null,
    },
    {
      id: "type",
      header: t("referenceEditor.typeColumn"),
      priority: "always",
      minWidth: 11,
      cell: ({ field }) => (
        <Select
          aria-label={t("referenceEditor.typeOf", { name: field.name })}
          data-field-type={field.id}
          value={field.type}
          disabled={editor.busy}
          options={DATA_TYPES.map((type) =>
            // A key cannot hold structured data (the server refuses it).
            type === "json" && isKey(field.id)
              ? {
                  value: type,
                  label: t("referenceEditor.jsonKeyOption"),
                  disabled: field.type !== "json",
                }
              : {
                  value: type,
                  label: t(`types.${type}`),
                  disabled: !referenceTypeAllowed(field, fields, type),
                },
          )}
          onValueChange={(type) =>
            void editor.changeType(field.id, type as DataType)
          }
        />
      ),
    },
  ];
  const detail = ({ field }: Row) => {
    const inference = pasted?.inferences[field.id];
    const constraint = referenceTypeConstraint(field, fields);
    if (!inference && !constraint) return null;
    // The reading the user chose is no assumption any more.
    const chosen = pasted?.chosen[field.id];
    const assumptions = inference?.assumptions.filter(
      (assumption) =>
        assumption !== "decimal_separator" && assumption !== "date_order",
    );
    const shown: typeof inference =
      inference && assumptions && chosen
        ? {
            ...inference,
            written: { ...inference.written, ...chosen },
            assumptions,
            confidence: assumptions.length ? "assumed" : "certain",
          }
        : inference;
    const question = editor.readingQuestions[field.id];
    return (
      <span className="flex flex-col gap-1">
        {shown ? (
          <InferenceHint
            inference={shown}
            type={field.type}
            reading={pasted?.readings[field.id]?.reading}
            assumed={!!chosen}
            failure={editor.pastedFailures[field.id]}
            asksReading
          />
        ) : null}
        {question ? (
          <span className="flex flex-col items-start gap-2 pb-2">
            <span>
              {t("referenceEditor.readingQuestion", {
                count: question.count,
                value: question.value,
              })}
            </span>
            <span className="flex flex-wrap gap-2">
              {question.answers.map((answer) => (
                <Button
                  key={answer.meaning}
                  variant="secondary"
                  size="small"
                  disabled={editor.busy}
                  aria-label={t("referenceEditor.readingAnswer", {
                    field: field.name,
                    value: question.value,
                    meaning: answer.meaning,
                  })}
                  onClick={() => editor.chooseReading(field.id, answer.reading)}
                >
                  {answer.meaning}
                </Button>
              ))}
            </span>
          </span>
        ) : null}
        {constraint ? (
          <span>
            {t(
              constraint === "currency"
                ? "currencyTypeHint"
                : "typeMetadataHint",
            )}
          </span>
        ) : null}
      </span>
    );
  };
  const retentionLocked = !!editor.initial;
  return (
    <div className="flex min-w-0 flex-col gap-6 p-1">
      <Field label={t("referenceName")} error={editor.nameError ?? undefined}>
        <Input
          ref={editor.nameInput}
          maxLength={100}
          autoComplete="off"
          required
          value={editor.name}
          disabled={editor.busy}
          onChange={(event) => editor.setName(event.target.value)}
        />
      </Field>
      <section aria-labelledby={headingId} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={headingId} className="m-0 text-lg font-semibold text-ink">
            {t("referenceEditor.edit")}
          </h2>
          <Button
            ref={addButton}
            variant="secondary"
            size="small"
            icon="plus"
            disabled={editor.busy}
            onClick={() => editor.setFieldFlyout({ id: null })}
          >
            {t("referenceEditor.addField")}
          </Button>
        </div>
        <DataTable<Row>
          label={t("referenceEditor.fieldsLabel")}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.field.id}
          rowDetail={detail}
          rowMenuLabel={({ field }) =>
            t("referenceEditor.fieldActions", { name: field.name })
          }
          rowMenu={({ field }) => {
            const removal = removeBlocked(field);
            const keyReason = keyBlocked(field);
            return (
              <>
                <DropdownMenuItem
                  icon="pencil"
                  disabled={editor.busy}
                  onClick={() => editor.setFieldFlyout({ id: field.id })}
                >
                  {t("referenceEditor.editField")}
                </DropdownMenuItem>
                {isKey(field.id) ? (
                  <DropdownMenuItem
                    disabled={keyFields.length === 1}
                    disabledReason={
                      keyFields.length === 1
                        ? t("referenceEditor.onlyKey")
                        : undefined
                    }
                    onClick={() => editor.removeFromKey(field.id)}
                  >
                    {t("referenceEditor.removeFromKey")}
                  </DropdownMenuItem>
                ) : (
                  <>
                    <DropdownMenuItem
                      disabled={!!keyReason}
                      disabledReason={keyReason}
                      onClick={() => editor.makeKey(field.id)}
                    >
                      {t("referenceEditor.makeKey")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={
                        !!keyReason || keyFields.length >= editor.maxKeyFields
                      }
                      disabledReason={
                        keyReason ??
                        (keyFields.length >= editor.maxKeyFields
                          ? t("referenceEditor.keyLimit")
                          : undefined)
                      }
                      onClick={() => editor.addToKey(field.id)}
                    >
                      {t("referenceEditor.addToKey")}
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuItem
                  icon="trash"
                  tone="danger"
                  disabled={!!removal}
                  disabledReason={removal}
                  onClick={() => void editor.removeField(field.id)}
                >
                  {t("referenceEditor.removeField")}
                </DropdownMenuItem>
              </>
            );
          }}
          empty={null}
        />
      </section>
      <div className="grid min-w-0 gap-4 phone:grid-cols-2">
        <Field
          label={t("retention")}
          description={
            retentionLocked
              ? t("referenceEditor.retentionLocked")
              : t("retentionHint")
          }
        >
          <Select
            value={editor.retention}
            disabled={retentionLocked || editor.busy}
            options={[
              { value: "forever", label: t("forever") },
              { value: "days", label: t("days") },
            ]}
            onValueChange={(value) =>
              editor.setRetention(value as "days" | "forever")
            }
          />
        </Field>
        {editor.retention === "days" ? (
          <Field
            label={t("retentionDays")}
            error={editor.daysError ?? undefined}
          >
            <Input
              ref={editor.daysInput}
              inputMode="numeric"
              autoComplete="off"
              value={editor.days}
              disabled={retentionLocked || editor.busy}
              onChange={(event) => editor.setDays(event.target.value)}
            />
          </Field>
        ) : null}
      </div>
      {editor.fieldFlyout ? (
        <FieldFlyout
          key={editor.fieldFlyout.id ?? "new"}
          open
          fieldId={editor.fieldFlyout.id}
          fields={fields}
          keyFields={keyFields}
          table={editor.title}
          returnFocusTo={editor.fieldFlyout.id ? undefined : addButton}
          onApply={editor.applyFields}
          onClose={() => editor.setFieldFlyout(null)}
          onDirtyChange={editor.setItemDirty}
        />
      ) : null}
    </div>
  );
}
