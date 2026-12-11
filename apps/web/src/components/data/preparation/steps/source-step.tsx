"use client";
import type { DataSource } from "@/lib/data-api";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { StepFormState } from "./step-state";

/** A source step: the dataset it reads. */
export function SourceStep({
  state: { sourceId, setSourceId },
  sources,
  t,
}: {
  state: StepFormState;
  sources: DataSource[];
  t: WebTranslator<"data">;
}) {
  return (
    <label className="field">
      {t("sourceName")}
      <select
        required
        value={sourceId}
        onChange={(event) => setSourceId(event.target.value)}
      >
        {sources.map((source) => (
          <option key={source.id} value={source.id}>
            {source.name}
          </option>
        ))}
      </select>
    </label>
  );
}
