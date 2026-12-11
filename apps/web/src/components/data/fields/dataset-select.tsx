"use client";
import { createContext, useCallback, useContext } from "react";
import type { PreparationNode } from "@netrics/domain";
import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import type { DataSource } from "@/lib/data-api";
import { useT } from "@/lib/i18n/client";

/**
 * The workspace's connection names by id, for the line under a dataset
 * that says where it comes from: two connections can each hold a
 * "Visitors by country". The Data page provides it.
 */
export const ConnectionNamesContext = createContext<Record<string, string>>({});

/** Where a dataset comes from: its connection, else its kind. */
export function useDatasetOrigin(): (source: DataSource) => string {
  const names = useContext(ConnectionNamesContext);
  const t = useT("data");
  return useCallback(
    (source) =>
      (source.connectionId ? names[source.connectionId] : undefined) ??
      t(source.kind === "source" ? "raw" : source.kind),
    [names, t],
  );
}

/**
 * One dataset of many (a workspace may hold 70 and more): a search field
 * over the names and their sources, each with its source on a second
 * line.
 */
export function DatasetSelect({
  label,
  sources,
  value,
  onChange,
  placeholder,
  disabled,
  error,
  id,
}: {
  label: string;
  sources: DataSource[];
  value: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** What is wrong with the choice (it is then aria-invalid). */
  error?: string;
  id?: string;
}) {
  const t = useT("data");
  const origin = useDatasetOrigin();
  return (
    <Field label={label} error={error}>
      <Combobox
        id={id}
        value={value || null}
        placeholder={placeholder ?? t("chooseSource")}
        disabled={disabled}
        required
        options={sources.map((source) => ({
          value: source.id,
          label: source.name,
          description: origin(source),
        }))}
        onValueChange={onChange}
        searchLabel={t("stepForm.searchDatasets")}
        emptyLabel={t("stepForm.noDataset")}
      />
    </Field>
  );
}

/**
 * What an append or a merge reads: an earlier step (`step:<id>`) or a
 * dataset (`dataset:<id>`), searchable, each with a second line (the
 * step's place, the dataset's source).
 */
export function InputSelect({
  label,
  inputNodes,
  nodeName,
  sources,
  value,
  onChange,
  error,
}: {
  label: string;
  inputNodes: PreparationNode[];
  nodeName: (node: PreparationNode) => string;
  sources: DataSource[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const t = useT("data");
  const origin = useDatasetOrigin();
  return (
    <Field label={label} error={error}>
      <Combobox
        value={value || null}
        placeholder={t("choose")}
        required
        options={[
          ...inputNodes.map((node, index) => ({
            value: "step:" + node.id,
            label: t("stepInput", { number: index + 1, name: nodeName(node) }),
            description: t("stepForm.earlierStep"),
          })),
          ...sources.map((source) => ({
            value: "dataset:" + source.id,
            label: source.name,
            description: t("stepForm.datasetFrom", { source: origin(source) }),
          })),
        ]}
        onValueChange={onChange}
        searchLabel={t("stepForm.searchInputs")}
        emptyLabel={t("stepForm.noInput")}
      />
    </Field>
  );
}
