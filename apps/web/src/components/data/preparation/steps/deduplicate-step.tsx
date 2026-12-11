"use client";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { StepFormState } from "./step-state";

/** A deduplicate step: which of the equal rows stays. */
export function DeduplicateStep({
  state: { keep, setKeep },
  t,
}: {
  state: StepFormState;
  t: WebTranslator<"data">;
}) {
  return (
    <Field label={t("keep")}>
      <Select
        value={keep}
        onValueChange={(next) => setKeep(next as typeof keep)}
        options={[
          { value: "first", label: t("first") },
          { value: "last", label: t("last") },
        ]}
      />
    </Field>
  );
}
