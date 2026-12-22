import { redirect } from "next/navigation";

import { can } from "@netrics/domain";

import { requireMembership } from "@/lib/membership";
import { welcomeRedirect } from "@/lib/overview";

export const dynamic = "force-dynamic";

interface WelcomePageProps {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ step?: string | string[] }>;
}

/**
 * The old first-run pages (`…/welcome`, `…/welcome?step=screen`) keep
 * answering, for bookmarks and old links: the first run is the
 * Overview's "Get started" now (spec "The first run, as one path"). A
 * temporary redirect, since where it leads depends on the role: the pair
 * flyout for `?step=screen` when the role may pair screens, else the
 * Overview. Nothing of the query is carried on. Signed out, the session
 * check sends the person to sign in; a non-member gets the workspace's
 * not found, as on every page of it.
 */
export default async function WelcomePage({
  params,
  searchParams,
}: WelcomePageProps) {
  const { workspaceId } = await params;
  const { step } = await searchParams;
  const { membership } = await requireMembership(workspaceId);
  redirect(
    welcomeRedirect({
      workspaceId,
      step,
      canPair: can(membership.role, "devices:manage"),
    }),
  );
}
