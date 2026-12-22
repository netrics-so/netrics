import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";

import { listWorkspaces } from "@/lib/api";
import { homeStep } from "@/lib/home-step";
import { getT } from "@/lib/i18n/server";
import { requireSession } from "@/lib/session";

import { NameWorkspace } from "./name-workspace";

export const dynamic = "force-dynamic";

type Query = Record<string, string | string[] | undefined>;

/** The person's workspaces, read once for the title and the page. */
const ownWorkspaces = cache(async () => {
  const { forwarded } = await requireSession();
  return (await listWorkspaces(forwarded)).workspaces;
});

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Query>;
}): Promise<Metadata> {
  const t = await getT("home");
  const step = homeStep({
    workspaces: await ownWorkspaces(),
    query: await searchParams,
  });
  const again = step.kind === "name" && step.again;
  return { title: `${again ? t("newTitle") : t("title")} · netrics` };
}

/**
 * `/` (spec "Name your workspace"): a signed-in person's start. With
 * workspaces it goes on to the first one (carrying `?oauth=`); with
 * `?new`, or without a workspace, it is the entry frame's "Name your
 * workspace" (lib/home-step.ts decides). Signed out: sign in.
 */
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const step = homeStep({
    workspaces: await ownWorkspaces(),
    query: await searchParams,
  });
  if (step.kind === "redirect") redirect(step.to);
  return (
    <NameWorkspace
      again={step.again}
      back={step.back}
      oauthFailed={step.oauth === "failed"}
    />
  );
}
