"use client";
import { createContext, useCallback, useContext, useMemo } from "react";
import type { PreparationNode } from "@netrics/domain";
import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import type { DataSource } from "@/lib/data-api";
import { useT } from "@/lib/i18n/client";

/**
 * What the Data page knows about where datasets come from, for the line
 * under a dataset that tells equal names apart: the connections' names
 * and the preparations' names, by id.
 */
export type DatasetOrigins = {
  connections: Record<string, string>;
  preparations: Record<string, string>;
};

export const DatasetOriginsContext = createContext<DatasetOrigins>({
  connections: {},
  preparations: {},
});

/** The preparation id of a prepared output (`prepared:<id>:<output>`). */
function preparationOf(source: DataSource): string | null {
  if (!source.id.startsWith("prepared:")) return null;
  const rest = source.id.slice("prepared:".length);
  const cut = rest.lastIndexOf(":");
  return cut > 0 ? rest.slice(0, cut) : null;
}

/**
 * Where a dataset comes from, as one line: its connection's name; for a
 * prepared output "Prepared · <its preparation>"; otherwise its kind
 * ("Reference table").
 */
export function useDatasetOrigin(): (source: DataSource) => string {
  const { connections, preparations } = useContext(DatasetOriginsContext);
  const t = useT("data");
  return useCallback(
    (source) => {
      const connection = source.connectionId
        ? connections[source.connectionId]
        : undefined;
      if (connection) return connection;
      const preparation = preparationOf(source);
      const name = preparation ? preparations[preparation] : undefined;
      if (name) return t("stepForm.preparedFrom", { name });
      return t(source.kind === "source" ? "raw" : source.kind);
    },
    [connections, preparations, t],
  );
}

/** How many column names a second line names before "+N". */
const NAMED_COLUMNS = 3;

/**
 * The second line of every dataset, told apart from its namesakes: the
 * origin, and where two datasets of one name still read the same, their
 * first column names ("Country, Visits, Day +2"): they do not change on
 * a sync, unlike a row count. Two that match even in those say so
 * ("same name and columns as another dataset") rather than read alike.
 */
function useDatasetLines(
  sources: DataSource[],
): (source: DataSource) => string {
  const origin = useDatasetOrigin();
  const t = useT("data");
  return useMemo(() => {
    const lines = new Map(sources.map((source) => [source.id, origin(source)]));
    const clashes = () => {
      const seen = new Map<string, number>();
      for (const source of sources) {
        const key = source.name + "\u0000" + lines.get(source.id);
        seen.set(key, (seen.get(key) ?? 0) + 1);
      }
      return (source: DataSource) =>
        seen.get(source.name + "\u0000" + lines.get(source.id))! > 1;
    };
    const first = clashes();
    for (const source of sources) {
      if (!first(source)) continue;
      const names = source.fields
        .slice(0, NAMED_COLUMNS)
        .map((field) => field.name);
      const more = source.fields.length - names.length;
      lines.set(
        source.id,
        t("stepForm.datasetColumnNames", {
          kind: lines.get(source.id)!,
          names:
            names.join(", ") +
            (more > 0 ? " " + t("stepForm.moreColumns", { count: more }) : ""),
        }),
      );
    }
    const second = clashes();
    for (const source of sources)
      if (second(source))
        lines.set(
          source.id,
          lines.get(source.id) + " · " + t("stepForm.sameAsAnother"),
        );
    return (source: DataSource) => lines.get(source.id) ?? origin(source);
  }, [sources, origin, t]);
}

/**
 * One dataset of many (a workspace may hold 70 and more): a search field
 * over the names and their sources, each with its source on a second
 * line. A chosen dataset that is gone reads "Not available any more".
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
  required = true,
  emptyLabel,
  description,
  describedBy,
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
  /** False for a picker that adds (Add table): nothing is missing. */
  required?: boolean;
  /** Shown when the search matches nothing ("No dataset matches"). */
  emptyLabel?: string;
  /** One line under it, tied to it (why it is disabled, say). */
  description?: string;
  /** Text elsewhere that describes it too (an id). */
  describedBy?: string;
}) {
  const t = useT("data");
  const line = useDatasetLines(sources);
  const options = useMemo(
    () =>
      sources.map((source) => ({
        value: source.id,
        label: source.name,
        description: line(source),
      })),
    [sources, line],
  );
  return (
    <Field label={label} error={error} description={description}>
      <Combobox
        id={id}
        aria-describedby={describedBy}
        value={value || null}
        placeholder={placeholder ?? t("chooseSource")}
        unavailableLabel={t("stepForm.datasetGone")}
        disabled={disabled}
        required={required}
        options={options}
        onValueChange={onChange}
        searchLabel={t("stepForm.searchDatasets")}
        emptyLabel={emptyLabel ?? t("stepForm.noDataset")}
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
  const line = useDatasetLines(sources);
  // Rebuilt each render (nodeName is new each time); the Combobox
  // compares the options by content.
  const options = [
    ...inputNodes.map((node, index) => ({
      value: "step:" + node.id,
      label: t("stepInput", { number: index + 1, name: nodeName(node) }),
      description: t("stepForm.earlierStep"),
    })),
    ...sources.map((source) => ({
      value: "dataset:" + source.id,
      label: source.name,
      description: t("stepForm.datasetFrom", { source: line(source) }),
    })),
  ];
  return (
    <Field label={label} error={error}>
      <Combobox
        value={value || null}
        placeholder={t("choose")}
        unavailableLabel={t("stepForm.datasetGone")}
        required
        options={options}
        onValueChange={onChange}
        searchLabel={t("stepForm.searchInputs")}
        emptyLabel={t("stepForm.noInput")}
      />
    </Field>
  );
}
