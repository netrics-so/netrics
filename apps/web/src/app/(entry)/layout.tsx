import type { ReactNode } from "react";

import { EntryShell } from "@/components/entry/entry-shell";
import { getCurrentMe } from "@/lib/current-user";

/**
 * The entry pages' frame (spec "The entry frame"): sign in, create
 * account, first setup, password reset, invitation, confirm address and
 * `/` (name your workspace) move into this group in Tasks 11 to 16; the
 * URLs stay. A signed-in person's footer names their address and offers
 * Sign out.
 */
export default async function EntryLayout({
  children,
}: {
  children: ReactNode;
}) {
  const me = await getCurrentMe();
  return (
    <EntryShell account={me ? { email: me.user.email } : null}>
      {children}
    </EntryShell>
  );
}
