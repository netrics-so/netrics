"use client";

import { useParams } from "next/navigation";

import { DataRouteNotFound } from "@/components/data-area/route-states";
import { workspacePath } from "@/lib/app-nav";

/** Not found below Data & measures: back to the workspace's overview. */
export default function DataNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <DataRouteNotFound backHref={workspacePath(workspaceId)} />;
}
