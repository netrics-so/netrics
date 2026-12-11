"use client";
import type { ModelEditorController } from "./use-model-editor";

/**
 * A select of the model's chosen tables, for the Measures and Dimensions
 * tabs (legacy bodies until Task 31); `blockedBy` names the help that
 * says why it is disabled.
 */
export function sourceSelectFor({
  t,
  selectedSources,
}: Pick<ModelEditorController, "t" | "selectedSources">) {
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
