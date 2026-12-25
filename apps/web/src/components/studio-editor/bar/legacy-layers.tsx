"use client";

import { useCallback } from "react";

import { AssignTvs } from "../assign-tvs";
import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import { PlayMode } from "../play-mode";

/**
 * The layers the bar opens (web UI redesign, stage 5, Task 8): today's
 * Play and "Show on screens", read from the Studio's contexts, inside the
 * legacy wrapper (`.studio-page`, `.studio`) until Task 19 rebuilds them
 * (plan "Surface roots, task by task"). The wrapper takes no room; it
 * sits outside the frame, whose size containment would hold Play's fixed
 * layer inside it.
 */
export function LegacyLayers() {
  const { workspaceId, can } = useStudio();
  const {
    state,
    draft,
    slide,
    theme,
    env,
    primaryFormat,
    draftLayouts,
    playing,
    setPlaying,
    assigning,
    setAssigning,
    activeDevices,
    degradable,
    load,
    dirty,
  } = useStudioModelContext();
  const { setDevices } = degradable;
  const stopPlaying = useCallback(() => setPlaying(false), [setPlaying]);
  return (
    <div
      className="studio-page studio"
      // studio.css makes the wrapper fill its parent: it holds only layers,
      // so it takes no room in the page (nor its gap).
      style={{ position: "absolute", width: 0, height: 0, minHeight: 0 }}
    >
      {playing && slide ? (
        <PlayMode
          document={draft}
          tokens={theme.tokens}
          env={env}
          primaryFormat={primaryFormat}
          layouts={draftLayouts}
          startSlideId={slide.id}
          onClose={stopPlaying}
        />
      ) : null}
      {can.manageDevices ? (
        <AssignTvs
          open={assigning}
          workspaceId={workspaceId}
          dashboardId={state.dashboardId}
          dashboardName={state.saved.name}
          devices={activeDevices}
          dashboardNames={new Map(Object.entries(load.dashboardNames))}
          unsaved={dirty}
          onClose={() => setAssigning(false)}
          onAssigned={(updated) =>
            setDevices((current) =>
              current
                ? current.map(
                    (device) =>
                      updated.find((other) => other.id === device.id) ?? device,
                  )
                : current,
            )
          }
        />
      ) : null}
    </div>
  );
}
