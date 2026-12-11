"use client";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";
import type { WebTranslator } from "@/lib/i18n/catalogs";

/** What a type change does with a value it cannot read (cast, detect). */
export function OnErrorField({
  value,
  onChange,
  t,
}: {
  value: "reject" | "null";
  onChange: (value: "reject" | "null") => void;
  t: WebTranslator<"data">;
}) {
  return (
    <Field label={t("onError")}>
      <Select
        value={value}
        onValueChange={(next) => onChange(next as typeof value)}
        options={[
          { value: "reject", label: t("reject") },
          { value: "null", label: t("useNull") },
        ]}
      />
    </Field>
  );
}
