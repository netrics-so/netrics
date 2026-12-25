"use client";
import type {
  DashboardDataFilter,
  DashboardFilterExclusion,
} from "@netrics/domain";

import { useT } from "@/lib/i18n/client";

// Which shared filters apply to a widget (web UI redesign, stage 5, Task
// 13): moved unchanged from shared-filters.tsx.

export function FilterExclusions({
  filters,
  exclusions,
  onChange,
}: {
  filters: DashboardDataFilter[];
  exclusions: DashboardFilterExclusion[];
  onChange: (value: DashboardFilterExclusion[]) => void;
}) {
  const t = useT("data.dashboard");
  return filters.length ? (
    <fieldset>
      <legend>{t("applicability")}</legend>
      <p className="help">{t("applicabilityHint")}</p>
      {filters.map((filter) => {
        const excluded = exclusions.find(
          (exclusion) => exclusion.filterId === filter.id,
        );
        return (
          <div className="field" key={filter.id}>
            <label className="check">
              <input
                type="checkbox"
                checked={!excluded}
                disabled={
                  filter.fixedValue !== undefined && filter.fixedValue !== null
                }
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? exclusions.filter(
                          (exclusion) => exclusion.filterId !== filter.id,
                        )
                      : [
                          ...exclusions,
                          {
                            filterId: filter.id,
                            reason: t("independentTotal"),
                          },
                        ],
                  )
                }
              />
              {filter.name}
            </label>
            {excluded ? (
              <input
                aria-label={t("exclusionReason", { name: filter.name })}
                value={excluded.reason}
                maxLength={200}
                onChange={(event) =>
                  onChange(
                    exclusions.map((exclusion) =>
                      exclusion.filterId === filter.id
                        ? { ...exclusion, reason: event.target.value }
                        : exclusion,
                    ),
                  )
                }
              />
            ) : null}
          </div>
        );
      })}
    </fieldset>
  ) : null;
}
