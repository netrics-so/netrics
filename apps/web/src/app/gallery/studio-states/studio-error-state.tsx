"use client";

import { StudioErrorView } from "@/app/workspaces/[workspaceId]/dashboards/[dashboardId]/studio/error-view";
import { homeHref } from "@/lib/entry-links";

/** A render error as Next hands it to the boundary, with a fixed reference. */
const FAILURE = Object.assign(new Error("The Studio could not be opened."), {
  digest: "2741936512",
});

const nothing = () => {};

/**
 * The Studio's error state as it shows a failed page read. This page has
 * no workspace or dashboard in its address, so "Back to the dashboard"
 * leads to `/`: the person's workspace, or sign in.
 */
export function StudioErrorState() {
  return (
    <StudioErrorView
      error={FAILURE}
      retry={nothing}
      unread={false}
      backHref={homeHref()}
    />
  );
}
