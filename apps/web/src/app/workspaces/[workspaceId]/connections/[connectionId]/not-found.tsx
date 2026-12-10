"use client";

import { useParams } from "next/navigation";

import { DataRouteNotFound } from "@/components/data-area/route-states";
import { workspacePath } from "@/lib/app-nav";

/**
 * No such source for this member (deleted, another workspace's, an id
 * typed by hand): back to the Connected list.
 */
export default function ConnectionNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <DataRouteNotFound backHref={workspacePath(workspaceId, "sources")} />;
}
