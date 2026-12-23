"use client";

import { useParams } from "next/navigation";

import { RouteNotFound } from "@/components/page/route-states";
import { dashboardsHref } from "@/lib/build-links";

/**
 * A dashboard that does not exist (deleted, or typed by hand): back to
 * Dashboards. In `(page)`, so it is this page's alone: TV mode keeps the
 * app's bare 404 (no admin chrome on a wall screen), the Studio has its
 * own (`studio/not-found.tsx`).
 */
export default function DashboardNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <RouteNotFound backHref={dashboardsHref(workspaceId)} />;
}
