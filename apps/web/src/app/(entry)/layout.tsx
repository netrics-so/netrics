import type { ReactNode } from "react";

import { EntryShell } from "@/components/entry/entry-shell";
import { SignedOutVisit } from "@/components/shell/session-notices";
import { getCurrentSession } from "@/lib/current-user";

/**
 * The entry pages' frame (spec "The entry frame"): sign in, create
 * account, first setup, password reset, invitation, confirm address and
 * `/` (name your workspace); the URLs stay. A signed-in person's footer
 * names their address and offers Sign out.
 *
 * Whether the visit is a signed-out one is the request's session, not
 * the page's path (SignedOutVisit): someone known to be signed out (no
 * session cookie, or the API answered 401) arriving on any entry page
 * loses the ended session's notices; a signed-in person keeps theirs on
 * every entry page (a reset link or an invitation opened signed in), and
 * so does a request that could not tell (the API unreachable).
 */
export default async function EntryLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getCurrentSession();
  return (
    <EntryShell account={session.me ? { email: session.me.user.email } : null}>
      <SignedOutVisit session={session.state} />
      {children}
    </EntryShell>
  );
}
