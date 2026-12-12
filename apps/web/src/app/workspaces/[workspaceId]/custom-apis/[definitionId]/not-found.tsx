"use client";

import { useParams } from "next/navigation";

import { DataRouteNotFound } from "@/components/data-area/route-states";
import { workspacePath } from "@/lib/app-nav";

/**
 * No such custom API for this member (another workspace's, an id typed
 * by hand), or an archived one's connect page: back to Custom APIs.
 */
export default function DefinitionNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return (
    <DataRouteNotFound backHref={workspacePath(workspaceId, "custom-apis")} />
  );
}
