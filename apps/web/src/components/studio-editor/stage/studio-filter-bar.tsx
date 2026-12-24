"use client";

import { DashboardFilters } from "@/components/studio/shared-filters";
import { pinnedTableVersions } from "@/lib/dashboard-data-api";

import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";

/**
 * The Studio's filter bar at the top of the stage (web UI redesign, stage
 * 5, Task 8): today's `DashboardFilters`, the preview values at the
 * draft's pinned table versions, inside the legacy wrapper until Task 18
 * puts `DashboardFilterBar` here. Nothing without shared filters.
 */
export function StudioFilterBar() {
  const { workspaceId } = useStudio();
  const { draft, filterValues, setFilterValues } = useStudioModelContext();
  const filters = draft.settings.dataFilters ?? [];
  if (filters.length === 0) return null;
  return (
    // studio.css makes the wrapper fill its parent; the bar keeps its own
    // height above the stage.
    <div
      className="studio-page studio mb-2.5 shrink-0"
      style={{ height: "auto", minHeight: 0 }}
    >
      <DashboardFilters
        workspaceId={workspaceId}
        valuesFrom={{ versions: pinnedTableVersions(draft.slides) }}
        filters={filters}
        values={filterValues}
        onChange={setFilterValues}
      />
    </div>
  );
}
