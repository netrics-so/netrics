"use client";

import { DashboardFilterBar } from "@/components/filters/dashboard-filter-bar";
import { pinnedTableVersions } from "@/lib/dashboard-data-api";

import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";

/**
 * The Studio's filter bar at the top of the stage (web UI redesign, stage
 * 5, Tasks 8 and 18): the shared `DashboardFilterBar`, its preview values
 * read at the draft's pinned table versions. Nothing without shared
 * filters.
 */
export function StudioFilterBar() {
  const { workspaceId } = useStudio();
  const { draft, filterValues, setFilterValues } = useStudioModelContext();
  const filters = draft.settings.dataFilters ?? [];
  if (filters.length === 0) return null;
  return (
    <div className="mb-2.5 shrink-0">
      <DashboardFilterBar
        workspaceId={workspaceId}
        valuesFrom={{ versions: pinnedTableVersions(draft.slides) }}
        filters={filters}
        values={filterValues}
        onValuesChange={setFilterValues}
      />
    </div>
  );
}
