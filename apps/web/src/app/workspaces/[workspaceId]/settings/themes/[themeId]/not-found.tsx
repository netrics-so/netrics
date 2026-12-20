"use client";

import { useParams } from "next/navigation";

import { RouteNotFound } from "@/components/page/route-states";
import { themesHref } from "@/lib/build-links";

/**
 * No such theme in this workspace (deleted meanwhile, an id typed by
 * hand): back to Themes.
 */
export default function ThemeNotFound() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <RouteNotFound backHref={themesHref(workspaceId)} />;
}
