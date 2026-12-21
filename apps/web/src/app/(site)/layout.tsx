import type { ReactNode } from "react";

import { SiteFrame } from "@/components/site/site-frame";
import { getCurrentSession } from "@/lib/current-user";

/**
 * Pages outside a workspace (account, status, device approval): the site
 * frame (spec "The site frame"), the shell's top bar without the menu and
 * its content container. Workspace pages have the app shell instead
 * (workspaces/[workspaceId]/layout.tsx); the kiosk is in app/(screen).
 */
export default async function SiteLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getCurrentSession();
  return (
    <SiteFrame me={session.me} signedOut={session.state === "signed-out"}>
      {children}
    </SiteFrame>
  );
}
