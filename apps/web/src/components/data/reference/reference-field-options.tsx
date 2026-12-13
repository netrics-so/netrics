"use client";
import { fieldFits, type DataField } from "@netrics/domain";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { useState } from "react";
import { useLocale, useT } from "@/lib/i18n/client";
import { literalFromInput } from "@/lib/literal-input";
import { FormatField } from "../fields/format-field";

/**
 * The Select value of "not a monetary amount": no field id holds a NUL,
 * so it never stands for a column (one whose id is "none", say).
 */
const NO_CURRENCY = "\u0000none";

/**
 * A reference table field's options, in its flyout: unit, currency
 * column and scale of an exact number, display format, missing values.
 * Unit metadata is authored alongside values; money never relies on its
 * label.
 */
export function ReferenceFieldOptions({
  field,
  fields,
  onChange,
  onCurrency,
  required,
}: {
  field: DataField;
  fields: DataField[];
  required: boolean;
  onChange: (patch: Partial<DataField>) => void;
  onCurrency: (id: string) => void;
}) {
  const t = useT("data");
  const locale = useLocale();
  // The typed text stays, marked, while it is not a whole number 0 to 18.
  const [scaleText, setScaleText] = useState(
    field.scale === undefined ? "" : String(field.scale),
  );
  const [scaleError, setScaleError] = useState<string | null>(null);
  const exact = field.type === "decimal" || field.type === "integer";
  return (
    <div className="grid min-w-0 gap-5">
      <Field label={t("unit")} description={t("unitHint")}>
        <Input
          maxLength={100}
          autoComplete="off"
          value={field.unit ?? ""}
          onChange={(event) =>
            onChange({
              // An amount with a currency column keeps a unit (#1024).
              unit:
                event.target.value ||
                (field.currencyField ? "currency" : undefined),
            })
          }
        />
      </Field>
      {exact ? (
        <>
          <Field label={t("currencyColumn")}>
            <Select
              value={field.currencyField ?? NO_CURRENCY}
              options={[
                { value: NO_CURRENCY, label: t("noCurrencyColumn") },
                ...fields
                  .filter(
                    (candidate) =>
                      candidate.id !== field.id &&
                      fieldFits("currency", candidate),
                  )
                  .map((candidate) => ({
                    value: candidate.id,
                    label: candidate.name,
                  })),
              ]}
              onValueChange={(id) => onCurrency(id === NO_CURRENCY ? "" : id)}
            />
          </Field>
          <Field label={t("decimalScale")} error={scaleError ?? undefined}>
            <Input
              inputMode="numeric"
              autoComplete="off"
              value={scaleText}
              onChange={(event) => {
                const text = event.target.value;
                setScaleText(text);
                if (!text.trim()) {
                  setScaleError(null);
                  onChange({ scale: undefined });
                  return;
                }
                const literal = literalFromInput("integer", text, locale);
                const scale = literal ? Number(literal.value) : NaN;
                if (scale >= 0 && scale <= 18) {
                  setScaleError(null);
                  onChange({ scale });
                } else setScaleError(t("referenceEditor.scaleInvalid"));
              }}
            />
          </Field>
        </>
      ) : null}
      {["integer", "number", "decimal"].includes(field.type) ? (
        <FormatField
          key={field.id}
          value={field.format}
          onChange={(format) => onChange({ format: format ?? undefined })}
          description={t("fieldFormat.formatHint")}
        />
      ) : null}
      <Checkbox
        label={t("allowMissing")}
        checked={!required && field.nullable}
        disabled={required}
        onCheckedChange={(nullable) => onChange({ nullable })}
      />
    </div>
  );
}
