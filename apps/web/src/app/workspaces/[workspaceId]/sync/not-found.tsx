"use client";

import { useParams } from "next/navigation";

import { RouteNotFound } from "@/components/page/route-states";
import { workspacePath } from "@/lib/app-nav";

/** Not found below Sync health: back to the workspace's sources. */
export default function SyncHealthNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <RouteNotFound backHref={workspacePath(workspaceId, "sources")} />;
}
