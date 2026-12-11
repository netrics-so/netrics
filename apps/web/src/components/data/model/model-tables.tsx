"use client";
import type { ModelEditorController } from "./use-model-editor";

/**
 * A select of the model's chosen tables; `blockedBy` names the help that
 * says why it is disabled.
 */
export function sourceSelectFor({ t, selectedSources }: ModelEditorController) {
  return (
    label: string,
    value: string,
    onChange: (id: string) => void,
    blockedBy?: string,
  ) => (
    <label className="field">
      {label}
      <select
        aria-describedby={blockedBy}
        disabled={!!blockedBy}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      >
        <option value="">{t("choose")}</option>
        {selectedSources.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The tables the model reads: one checkbox each, locked while in use. */
export function ModelTables({ editor }: { editor: ModelEditorController }) {
  const { t, sources, definition, change } = editor;
  return (
    <section className="data-model-section">
      <h3>{t("datasets")}</h3>
      <div className="data-source-checks">
        {sources.map((source) => {
          const used =
            definition.relationships.some(
              (r) =>
                r.from.datasetId === source.id || r.to.datasetId === source.id,
            ) ||
            definition.dimensions.some((d) => d.datasetId === source.id) ||
            definition.measures.some(
              (m) => m.kind === "aggregate" && m.datasetId === source.id,
            );
          return (
            <label className="check" key={source.id}>
              <input
                type="checkbox"
                checked={definition.datasets.includes(source.id)}
                disabled={used}
                onChange={(e) =>
                  change({
                    datasets: e.target.checked
                      ? [...definition.datasets, source.id]
                      : definition.datasets.filter((id) => id !== source.id),
                  })
                }
              />
              {source.name}
            </label>
          );
        })}
      </div>
    </section>
  );
}
