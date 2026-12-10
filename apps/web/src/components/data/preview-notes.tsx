"use client";
import { Banner } from "@netrics/ui/components/banner";
import { useT } from "@/lib/i18n/client";
const labels = [
  "data_source_pending",
  "data_source_not_synced",
  "aggregate_missing_inputs",
  "decimal_rounded",
  "division_by_zero",
  "retained_source_history_incomplete",
  "source_history_incomplete",
  "model_window_history_incomplete",
  "prepared_cache_capacity_reached",
  "using_last_valid_source_snapshot",
  "model_filter_value_unknown",
] as const;
/** What a preview or model result warns about, as one warning Banner. */
export function PreviewNotes({ warnings }: { warnings: string[] }) {
  const t = useT("data");
  if (!warnings.length) return null;
  return (
    <Banner
      tone="warning"
      role="note"
      aria-label={t("warnings")}
      title={t("warnings")}
    >
      <ul className="m-0 flex list-disc flex-col gap-0.5 ps-4">
        {warnings.map((warning) => {
          const key = labels.find((label) => label === warning) ?? "generic";
          return <li key={warning}>{t(`warningLabels.${key}`)}</li>;
        })}
      </ul>
    </Banner>
  );
}
