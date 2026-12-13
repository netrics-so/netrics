"use client";

import type { CustomApiField } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { useFieldMessages } from "@netrics/ui/components/field-message";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";

import {
  setFieldCurrency,
  setNullable,
  updateField,
} from "@/lib/custom-api-builder";
import { FIELD_IDS } from "@/lib/custom-api-field-issues";
import { useT } from "@/lib/i18n/client";

import { issueProps, useFieldIssue } from "./field-issues";
import type { StepProps } from "./step-props";

// The field mapping's parts (plan Task 23): a field's details editor
// and its type select.

const NUMERIC = new Set<string>(["integer", "number", "decimal"]);
const MONEY = new Set<string>(["integer", "decimal"]);

/** A field's details editor: its inputs' ids. */
export const detailIds = (field: Pick<CustomApiField, "id">) => ({
  name: FIELD_IDS.fieldDetail(field.id, "name"),
  unit: FIELD_IDS.fieldDetail(field.id, "unit"),
  currency: FIELD_IDS.fieldDetail(field.id, "currency"),
  retention: FIELD_IDS.fieldDetail(field.id, "retention"),
});

/**
 * One field's details under the table: its name (a long one wraps in
 * the title), unit and currency for figures, whether it may be empty,
 * and its classification (with how long personal data is kept).
 */
export function FieldDetails({
  field,
  state,
  update,
  onDone,
}: StepProps & { field: CustomApiField; onDone: () => void }) {
  const t = useT("customApi.response");
  const ids = detailIds(field);
  const key = state.stream.keyFields[0] ?? null;
  const strings = state.stream.fields.filter(
    (f) => f.type === "string" && !f.role,
  );
  const named = (label: string) => `${field.path}: ${label}`;
  // A refusal that names one of these fields shows at it.
  const nameIssue = useFieldIssue(ids.name);
  const unitIssue = useFieldIssue(ids.unit);
  const retentionIssue = useFieldIssue(ids.retention);
  return (
    <Card
      title={field.name || field.path}
      description={field.path}
      headingLevel={4}
      as="div"
      data-testid="custom-api-field-details"
      footer={
        <Actions align="end">
          <Button variant="secondary" onClick={onDone}>
            {t("mapping.done")}
          </Button>
        </Actions>
      }
    >
      <div className="grid min-w-0 gap-4 phone:grid-cols-2">
        <Field
          label={t("columns.name")}
          className="phone:col-span-2"
          {...issueProps(nameIssue)}
        >
          <Input
            id={ids.name}
            aria-label={named(t("columns.name"))}
            value={field.name}
            maxLength={100}
            onChange={(event) =>
              update((current) =>
                updateField(current, field.id, { name: event.target.value }),
              )
            }
          />
        </Field>
        {NUMERIC.has(field.type) ? (
          <Field label={t("columns.unit")} {...issueProps(unitIssue)}>
            <Input
              id={ids.unit}
              aria-label={named(t("columns.unit"))}
              value={field.unit ?? ""}
              maxLength={100}
              onChange={(event) =>
                update((current) =>
                  updateField(current, field.id, {
                    unit: event.target.value || undefined,
                  }),
                )
              }
            />
          </Field>
        ) : null}
        {MONEY.has(field.type) && strings.length ? (
          <Field label={t("columns.currency")}>
            <Select
              id={ids.currency}
              aria-label={named(t("columns.currency"))}
              value={field.currencyField ?? "none"}
              onValueChange={(value) =>
                update((current) =>
                  // A currency that is never empty, and a unit.
                  setFieldCurrency(
                    current,
                    field.id,
                    value === "none" ? undefined : value,
                  ),
                )
              }
              options={[
                { value: "none", label: t("noCurrency") },
                ...strings.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
          </Field>
        ) : null}
        <Field label={t("columns.classification")}>
          <Select
            aria-label={named(t("columns.classification"))}
            value={field.classification}
            onValueChange={(value) => {
              const classification = value as CustomApiField["classification"];
              update((current) =>
                updateField(current, field.id, {
                  classification,
                  retentionDays:
                    classification === "personal"
                      ? (field.retentionDays ?? 90)
                      : undefined,
                }),
              );
            }}
            options={(["public", "internal", "personal"] as const).map(
              (value) => ({ value, label: t(`classifications.${value}`) }),
            )}
          />
        </Field>
        {field.classification === "personal" ? (
          <Field label={t("columns.retention")} {...issueProps(retentionIssue)}>
            <Input
              id={ids.retention}
              type="number"
              inputMode="numeric"
              min={1}
              aria-label={named(t("columns.retention"))}
              value={field.retentionDays ?? ""}
              onChange={(event) =>
                update((current) =>
                  updateField(current, field.id, {
                    retentionDays: Number(event.target.value) || undefined,
                  }),
                )
              }
            />
          </Field>
        ) : null}
        <Checkbox
          className="phone:col-span-2"
          label={t("columns.nullable")}
          {...(key === field.id ? { description: t("keyNotNullable") } : {})}
          checked={field.nullable}
          disabled={key === field.id}
          onCheckedChange={(checked) =>
            update((current) => setNullable(current, field.id, checked))
          }
        />
      </div>
    </Card>
  );
}

/**
 * A field's type: the package Select, described by what the test
 * suggested in the package's description line (useFieldMessages), as a
 * Field's description is.
 */
export function TypeSelect({
  label,
  value,
  description,
  options,
  onChange,
}: {
  label: string;
  value: string;
  description?: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const { describedBy, messages } = useFieldMessages(
    description ? { description } : {},
  );
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-slot="type-select">
      <Select
        aria-label={label}
        {...(describedBy ? { "aria-describedby": describedBy } : {})}
        value={value}
        onValueChange={onChange}
        options={options}
      />
      {messages}
    </div>
  );
}
