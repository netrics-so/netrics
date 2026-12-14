"use client";

import { useParams } from "next/navigation";

import { RouteNotFound } from "@/components/page/route-states";
import { workspacePath } from "@/lib/app-nav";

/** Not found below the Connected list: back to the workspace's overview. */
export default function SourcesNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <RouteNotFound backHref={workspacePath(workspaceId)} />;
}
