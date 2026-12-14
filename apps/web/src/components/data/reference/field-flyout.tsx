"use client";
import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { DATA_TYPES, type DataField, type DataType } from "@netrics/domain";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { newDataId } from "@/lib/data-editing";
import { useT } from "@/lib/i18n/client";
import { setReferenceCurrency } from "@/lib/reference-fields";
import { ItemFlyout } from "../editor/item-flyout";
import { ReferenceFieldOptions } from "./reference-field-options";

/**
 * One field's flyout: its name, a new field's type, and its options
 * (unit, currency, scale, format, missing values). Input stays here
 * until Apply, which hands the editor the whole list of fields (a
 * currency column chosen here changes that column too). Unsaved input
 * asks before the flyout closes, and counts as unsaved for the page.
 */
export function FieldFlyout({
  open,
  fieldId,
  fields,
  keyFields,
  table,
  onApply,
  onClose,
  onDirtyChange,
  returnFocusTo,
}: {
  open: boolean;
  /** The field edited; null: a new one. */
  fieldId: string | null;
  fields: DataField[];
  keyFields: readonly string[];
  /** The table's name, for the description. */
  table: string;
  onApply: (fields: DataField[]) => void;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
  /** The button that opened it (Add field); a menu item needs none. */
  returnFocusTo?: RefObject<HTMLElement | null> | undefined;
}) {
  const t = useT("data");
  const formId = useId();
  const [id] = useState(() => fieldId ?? newDataId());
  const [draft, setDraft] = useState<DataField[]>(() =>
    fieldId
      ? fields
      : [...fields, { id, name: "", type: "string", nullable: true }],
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const field = draft.find((item) => item.id === id);
  const original = fields.find((item) => item.id === fieldId);
  const dirty = fieldId
    ? JSON.stringify(draft) !== JSON.stringify(fields)
    : !!field?.name.trim() || field?.type !== "string";
  if (!field) return null;
  const change = (patch: Partial<DataField>) =>
    setDraft((list) =>
      list.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!field?.name.trim()) {
      setNameError(t("referenceEditor.nameRequired"));
      nameInput.current?.focus();
      return;
    }
    // A value the form marks (a scale, a currency code): there first.
    const marked = event.currentTarget.querySelector<HTMLElement>(
      'input:invalid, textarea:invalid, input[aria-invalid="true"]',
    );
    if (marked) {
      marked.focus();
      return;
    }
    onApply(
      draft.map((item) =>
        item.id === id ? { ...item, name: item.name.trim() } : item,
      ),
    );
  }
  const required =
    keyFields.includes(id) ||
    draft.some((candidate) => candidate.currencyField === id);
  return (
    <ItemFlyout
      open={open}
      title={
        fieldId ? (original?.name ?? field.name) : t("referenceEditor.newField")
      }
      description={t("referenceEditor.fieldOf", { table })}
      formId={formId}
      dirty={dirty}
      submitLabel={
        fieldId ? t("referenceEditor.apply") : t("referenceEditor.addField")
      }
      onClose={onClose}
      onSubmit={submit}
      onDirtyChange={onDirtyChange}
      returnFocusTo={returnFocusTo}
    >
      <Field
        label={t("referenceEditor.fieldName")}
        error={nameError ?? undefined}
      >
        <Input
          ref={nameInput}
          maxLength={100}
          autoComplete="off"
          value={field.name}
          onChange={(event) => {
            change({ name: event.target.value });
            if (event.target.value.trim()) setNameError(null);
          }}
        />
      </Field>
      {fieldId ? null : (
        <Field label={t("referenceEditor.typeColumn")}>
          <Select
            value={field.type}
            options={DATA_TYPES.map((type) => ({
              value: type,
              label: t(`types.${type}`),
            }))}
            onValueChange={(type) =>
              change({
                type: type as DataType,
                ...(["integer", "number", "decimal"].includes(type)
                  ? {}
                  : { format: undefined }),
              })
            }
          />
        </Field>
      )}
      <ReferenceFieldOptions
        field={field}
        fields={draft}
        required={required}
        onChange={change}
        onCurrency={(currency) =>
          setDraft((list) => setReferenceCurrency(list, id, currency))
        }
      />
    </ItemFlyout>
  );
}
