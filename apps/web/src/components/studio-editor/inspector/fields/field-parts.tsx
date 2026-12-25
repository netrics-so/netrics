"use client";

import { useT } from "@/lib/i18n/client";

// The small parts the old field groups share (web UI redesign, stage 5,
// Task 13): moved unchanged from widget-panel.tsx; they go with the last
// family that reads them (Task 17).

export function Check({
  checked,
  onChange,
  children,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: string;
  disabled?: boolean;
}) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      {children}
    </label>
  );
}

export const ALIGNMENTS = ["start", "center", "end"] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

export function AlignField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: Alignment;
  onChange: (value: Alignment) => void;
}) {
  const t = useT("studio.widgetPanel");
  return (
    <div className="field">
      <label htmlFor={id}>{t("align")}</label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as Alignment)}
      >
        {ALIGNMENTS.map((key) => (
          <option key={key} value={key}>
            {t(`alignments.${key}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
