"use client";

import { useParams } from "next/navigation";

import { RouteNotFound } from "@/components/page/route-states";
import { workspacePath } from "@/lib/app-nav";

/** Not found below Data & measures: back to the workspace's overview. */
export default function DataNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <RouteNotFound backHref={workspacePath(workspaceId)} />;
}
