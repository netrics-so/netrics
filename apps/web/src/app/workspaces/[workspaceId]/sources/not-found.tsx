"use client";

import { useParams } from "next/navigation";

import { DataRouteNotFound } from "@/components/data-area/route-states";
import { workspacePath } from "@/lib/app-nav";

/** Not found below the Connected list: back to the workspace's overview. */
export default function SourcesNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <DataRouteNotFound backHref={workspacePath(workspaceId)} />;
}
