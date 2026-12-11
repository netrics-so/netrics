"use client";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { Textarea } from "@netrics/ui/components/textarea";

import {
  initialItemValues,
  readConfigItems,
  writeConfigItems,
  type ConfigField,
} from "@/lib/config-schema";
import { useT } from "@/lib/i18n/client";

interface ConfigFieldsProps {
  fields: ConfigField[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  disabled?: boolean;
  /** Messages from the server, per field key. */
  errors?: Record<string, string | undefined>;
  /**
   * The language of a message that is not the page's (the server's
   * English in a German page), per field key: marked with `lang`.
   */
  errorLangs?: Record<string, string | undefined>;
}

/** Renders one input per manifest configSchema property (subset subset). */
export function ConfigFields({
  fields,
  values,
  onChange,
  disabled,
  errors = {},
  errorLangs = {},
}: ConfigFieldsProps) {
  const t = useT("connections.config");
  if (fields.length === 0) {
    return <p className="m-0 text-sm text-ink-muted">{t("none")}</p>;
  }
  return (
    <>
      {fields.map((field) =>
        field.type === "array" ? (
          <ConfigList
            key={field.key}
            field={field}
            value={values[field.key] ?? ""}
            disabled={disabled}
            error={errors[field.key]}
            errorLang={errorLangs[field.key]}
            onChange={(value) => onChange(field.key, value)}
          />
        ) : (
          <ScalarField
            key={field.key}
            id={`config-${field.key}`}
            field={field}
            value={values[field.key] ?? ""}
            disabled={disabled}
            error={errors[field.key]}
            errorLang={errorLangs[field.key]}
            onChange={(value) => onChange(field.key, value)}
          />
        ),
      )}
    </>
  );
}

interface ScalarFieldProps {
  id: string;
  field: ConfigField;
  value: string;
  disabled?: boolean | undefined;
  error?: string | undefined;
  errorLang?: string | undefined;
  onChange: (value: string) => void;
}

/**
 * One field: a Select for a choice (an enum, or yes/no) with "—" for
 * none, a number input, or a text input or text area. The server's
 * message for the field replaces its description and is tied to it.
 */
function ScalarField({
  id,
  field,
  value,
  disabled,
  error,
  errorLang,
  onChange,
}: ScalarFieldProps) {
  const t = useT("connections.config");
  const choices = field.enumValues
    ? field.enumValues.map((option) => ({ value: option, label: option }))
    : field.type === "boolean"
      ? [
          { value: "true", label: t("yes") },
          { value: "false", label: t("no") },
        ]
      : null;
  return (
    <Field
      label={field.label}
      {...(field.required ? {} : { optionalLabel: t("optional") })}
      {...(field.description ? { description: field.description } : {})}
      {...(error ? { error } : {})}
      {...(error && errorLang ? { errorLang } : {})}
    >
      {choices ? (
        <Select
          id={id}
          options={[{ value: "", label: "—" }, ...choices]}
          value={value}
          onValueChange={onChange}
          disabled={disabled}
        />
      ) : field.type === "integer" || field.type === "number" ? (
        <Input
          id={id}
          type="number"
          inputMode={field.type === "integer" ? "numeric" : "decimal"}
          value={value}
          disabled={disabled}
          {...(field.type === "integer" ? { step: 1 } : {})}
          {...(field.minimum !== undefined ? { min: field.minimum } : {})}
          {...(field.maximum !== undefined ? { max: field.maximum } : {})}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : field.multiline ? (
        <Textarea
          id={id}
          rows={3}
          value={value}
          disabled={disabled}
          {...(field.maxLength !== undefined
            ? { maxLength: field.maxLength }
            : {})}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input
          id={id}
          type="text"
          value={value}
          disabled={disabled}
          {...(field.maxLength !== undefined
            ? { maxLength: field.maxLength }
            : {})}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}

interface ConfigListProps {
  field: ConfigField;
  value: string;
  disabled?: boolean | undefined;
  error?: string | undefined;
  errorLang?: string | undefined;
  onChange: (value: string) => void;
}

/**
 * An array of objects (#874): one group per entry with the item fields,
 * and buttons to add an entry (up to maxItems) and to remove one (down to
 * minItems).
 */
function ConfigList({
  field,
  value,
  disabled,
  error,
  errorLang,
  onChange,
}: ConfigListProps) {
  const t = useT("connections.config");
  const items = readConfigItems(value);
  const itemFields = field.itemFields ?? [];
  const max = field.maxItems;
  const min = field.minItems ?? 0;
  const id = `config-${field.key}`;
  const description =
    [field.description, max !== undefined ? t("listLimit", { max }) : null]
      .filter(Boolean)
      .join(" ") || undefined;
  const update = (next: Record<string, string>[]) =>
    onChange(writeConfigItems(next));
  return (
    <FieldGroup
      label={field.label}
      {...(field.required ? {} : { optionalLabel: t("optional") })}
      {...(description ? { description } : {})}
      {...(error ? { error } : {})}
      {...(error && errorLang ? { errorLang } : {})}
      disabled={disabled}
    >
      {items.map((item, index) => (
        <Card as="div" key={index}>
          <FieldGroup
            label={t("listItem", { number: index + 1 })}
            disabled={disabled}
            data-testid={`${id}-entry`}
          >
            {itemFields.map((itemField) => (
              <ScalarField
                key={itemField.key}
                id={`${id}-${index}-${itemField.key}`}
                field={itemField}
                value={item[itemField.key] ?? ""}
                disabled={disabled}
                onChange={(next) =>
                  update(
                    items.map((entry, at) =>
                      at === index
                        ? { ...entry, [itemField.key]: next }
                        : entry,
                    ),
                  )
                }
              />
            ))}
            {items.length > min ? (
              <Actions>
                <Button
                  variant="secondary"
                  icon="trash"
                  disabled={disabled}
                  onClick={() => update(items.filter((_, at) => at !== index))}
                >
                  {t("removeItem", { number: index + 1 })}
                </Button>
              </Actions>
            ) : null}
          </FieldGroup>
        </Card>
      ))}
      {max === undefined || items.length < max ? (
        <Actions>
          <Button
            variant="secondary"
            icon="plus"
            disabled={disabled}
            onClick={() => update([...items, initialItemValues(itemFields)])}
          >
            {t("addItem")}
          </Button>
        </Actions>
      ) : null}
    </FieldGroup>
  );
}
