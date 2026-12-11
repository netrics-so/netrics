"use client";
import type { DataSource } from "@/lib/data-api";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { DatasetSelect } from "../../fields/dataset-select";
import type { StepFormState } from "./step-state";

/** A source step: the dataset it reads, searchable among many. */
export function SourceStep({
  state: { sourceId, setSourceId, fieldErrors },
  sources,
  t,
}: {
  state: StepFormState;
  sources: DataSource[];
  t: WebTranslator<"data">;
}) {
  return (
    <DatasetSelect
      label={t("sourceName")}
      sources={sources}
      value={sourceId}
      onChange={setSourceId}
      error={fieldErrors.source}
    />
  );
}
