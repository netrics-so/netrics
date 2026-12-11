"use client";
import { DATA_TYPES, type DataType, type Locale } from "@netrics/domain";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { OnErrorField } from "./on-error-field";
import type { StepFormState } from "./step-state";

const GRID = "grid min-w-0 gap-4 phone:grid-cols-2";

/** A cast step: the type a column becomes and how its text is read. */
export function CastStep({
  state: { toType, setToType, onError, setOnError, castRead, setCastRead },
  castReadable,
  locale,
  t,
}: {
  state: StepFormState;
  /** The column is text and the type is read from it (#958). */
  castReadable: boolean;
  locale: Locale;
  t: WebTranslator<"data">;
}) {
  return (
    <>
      <div className={GRID}>
        <Field label={t("type")}>
          <Select
            value={toType}
            onValueChange={(next) => setToType(next as DataType)}
            options={DATA_TYPES.map((type) => ({
              value: type,
              label: t(`types.${type}`),
            }))}
          />
        </Field>
        <OnErrorField value={onError} onChange={setOnError} t={t} />
      </div>
      {castReadable ? (
        <Checkbox
          label={t("readValues")}
          description={t("readValuesHint")}
          checked={!!castRead}
          onCheckedChange={(checked) =>
            setCastRead(
              checked
                ? {
                    decimalSeparator: locale === "de" ? "," : ".",
                    dateOrder: "dmy",
                  }
                : null,
            )
          }
        />
      ) : null}
      {castReadable && castRead ? (
        <div className={GRID}>
          <Field label={t("decimalSeparator")}>
            <Select
              value={castRead.decimalSeparator ?? "."}
              onValueChange={(next) =>
                setCastRead({
                  ...castRead,
                  decimalSeparator: next as "." | ",",
                })
              }
              options={[
                { value: ".", label: t("decimalPointOption") },
                { value: ",", label: t("decimalCommaOption") },
              ]}
            />
          </Field>
          <Field label={t("dateOrder")}>
            <Select
              value={castRead.dateOrder ?? "dmy"}
              onValueChange={(next) =>
                setCastRead({ ...castRead, dateOrder: next as "dmy" | "mdy" })
              }
              options={[
                { value: "dmy", label: t("dayFirstOption") },
                { value: "mdy", label: t("monthFirstOption") },
              ]}
            />
          </Field>
        </div>
      ) : null}
    </>
  );
}
