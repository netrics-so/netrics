"use client";

import StudioError from "@/app/workspaces/[workspaceId]/dashboards/[dashboardId]/studio/error";

/** A render error as Next hands it to the boundary, with a fixed reference. */
const FAILURE = Object.assign(new Error("The Studio could not be opened."), {
  digest: "2741936512",
});

const nothing = () => {};

/** The Studio's error boundary as it shows a failed page read. */
export function StudioErrorState() {
  return <StudioError error={FAILURE} reset={nothing} retry={nothing} />;
}
