"use client";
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
    <label className="field">
      {t("keep")}
      <select
        value={keep}
        onChange={(e) => setKeep(e.target.value as typeof keep)}
      >
        <option value="first">{t("first")}</option>
        <option value="last">{t("last")}</option>
      </select>
    </label>
  );
}
