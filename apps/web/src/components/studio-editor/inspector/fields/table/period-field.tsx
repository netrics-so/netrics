"use client";

import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";
import type { ReactElement } from "react";

import type { MetricPeriod } from "@netrics/contracts";
import { PERIODS, periodLabel } from "@netrics/domain";

import { useLocale, useT } from "@/lib/i18n/client";

/**
 * The period a metric or a compare widget reads: a `Select` of every
 * period, in their order, named in the reader's language.
 */
export function PeriodField({
  value,
  onValueChange,
  label,
  description,
}: {
  value: MetricPeriod;
  onValueChange(period: MetricPeriod): void;
  /** The field's label; "Period" when absent. */
  label?: string;
  /** A line under the label (a compare's shared period). */
  description?: string;
}): ReactElement {
  const locale = useLocale();
  const t = useT("studio.fields.metric");
  return (
    <Field
      label={label ?? t("period")}
      {...(description ? { description } : {})}
    >
      <Select
        options={PERIODS.map((option) => ({
          value: option,
          label: periodLabel(option, locale),
        }))}
        value={value}
        onValueChange={(next) => onValueChange(next as MetricPeriod)}
      />
    </Field>
  );
}
