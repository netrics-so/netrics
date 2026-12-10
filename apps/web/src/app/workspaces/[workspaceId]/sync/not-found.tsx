"use client";

import { useParams } from "next/navigation";

import { DataRouteNotFound } from "@/components/data-area/route-states";
import { workspacePath } from "@/lib/app-nav";

/** Not found below Sync health: back to the workspace's sources. */
export default function SyncHealthNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <DataRouteNotFound backHref={workspacePath(workspaceId, "sources")} />;
}
