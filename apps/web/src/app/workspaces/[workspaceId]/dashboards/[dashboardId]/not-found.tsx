"use client";

import { useParams } from "next/navigation";

import { RouteNotFound } from "@/components/page/route-states";
import { dashboardsHref } from "@/lib/build-links";

/** A dashboard that does not exist (deleted, or typed by hand): back to Dashboards. */
export default function DashboardNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <RouteNotFound backHref={dashboardsHref(workspaceId)} />;
}
