import type { Metadata } from "next";
import type { ReactNode } from "react";

import { getT } from "@/lib/i18n/server";

import { openStudio } from "../load";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("studio.editor");
  return { title: t("pageTitle") };
}

/**
 * The Studio's gate (spec "States", the Studio's half of #1390): reads the
 * membership and the dashboard and answers before anything streams, so an
 * unknown dashboard (or another workspace's) is a 404 with `../not-found.tsx`
 * inside the shell, a viewer goes to the dashboard page and an archived
 * original to its read-only path. In the route group `(editor)` because a
 * segment's not-found and error boundaries wrap its children, not its own
 * layout: `studio/not-found.tsx` and `studio/error.tsx` sit above this.
 * The reads are cached per request (`../load.ts`): the page reuses them.
 */
export default async function StudioLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ workspaceId: string; dashboardId: string }>;
}) {
  const { workspaceId, dashboardId } = await params;
  await openStudio(workspaceId, dashboardId);
  return children;
}
