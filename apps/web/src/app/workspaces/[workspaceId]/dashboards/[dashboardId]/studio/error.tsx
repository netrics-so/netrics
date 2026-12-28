"use client";

import { useParams } from "next/navigation";

import { dashboardHref, dashboardsHref } from "@/lib/build-links";

import { StudioErrorView } from "./error-view";
import { dashboardUnread } from "./unread";

/**
 * The Studio could not be opened (spec "States", #1396): what failed as
 * the page's heading, "Try again" (Next's `retry`: the route's server
 * reads again; a retry that fails again puts the focus on the title) and
 * the way back: to the dashboard, or to Dashboards when the dashboard
 * itself could not be read (`load.ts` marks that error). Inside the
 * workspace shell: it catches `(editor)/layout.tsx` and the page below
 * it. TV mode keeps its own (`../tv/error.tsx`).
 */
export default function StudioError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  const { workspaceId, dashboardId } = useParams<{
    workspaceId: string;
    dashboardId: string;
  }>();
  const unread = dashboardUnread(error.digest);
  return (
    <StudioErrorView
      error={error}
      retry={retry}
      unread={unread}
      backHref={
        unread
          ? dashboardsHref(workspaceId)
          : dashboardHref(workspaceId, dashboardId)
      }
    />
  );
}
