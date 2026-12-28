import type { Metadata } from "next";
import { headers } from "next/headers";

import {
  InvitationActions,
  InvitationClosed,
  InvitationNotFound,
} from "./invitation-actions";
import { EntryUnavailable } from "@/components/entry/entry-unavailable";
import { getInvitationPreview, getSetupStatus } from "@/lib/api";
import { forwardedHeaders } from "@/lib/api-fetch";
import { inviteHref } from "@/lib/entry-links";
import { getT } from "@/lib/i18n/server";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("invite");
  return { title: `${t("accept")} · netrics` };
}

/**
 * An invitation's page (spec "Invitation"): the preview and the session,
 * read on the server, decide the block.
 *
 * - Unknown (the API knows no such token, or the path is no token at
 *   all): "Invitation not found", nothing else.
 * - Used, withdrawn or expired: the workspace's name, the state's
 *   sentence and "Sign in" (signed in: whom as, and "Continue").
 * - Pending: InvitationActions, with the preview (the workspace's name,
 *   the invited address, the role: what the API's public preview shows,
 *   nothing more), this browser's address and the installation's terms
 *   for the account form.
 *
 * The token is the path's: next.config.ts serves this route with
 * `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. It goes
 * from here to the API's preview (server side), to InvitationActions'
 * props, and from there into the sign-up's header and the accept call's
 * path only. An API that cannot be reached is the frame's error state;
 * its "Try again" is this same page.
 */
export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const preview = await getInvitationPreview(token).catch(
    () => "unavailable" as const,
  );
  if (preview === "unavailable") {
    return <EntryUnavailable retryHref={inviteHref(token)} />;
  }
  if (!preview) return <InvitationNotFound />;
  const forwarded = forwardedHeaders(await headers());
  if (preview.status !== "pending")
    return (
      <InvitationClosed
        workspace={preview.workspaceName}
        status={preview.status}
        signedIn={(await getSessionUser(forwarded))?.email ?? null}
      />
    );

  // The terms are read signed in too: "Sign out and continue" shows the
  // account form in place, before the refreshed render arrives.
  const [user, setup] = await Promise.all([
    getSessionUser(forwarded),
    getSetupStatus().catch(() => null),
  ]);
  if (!user && !setup) {
    return <EntryUnavailable retryHref={inviteHref(token)} />;
  }
  return (
    <InvitationActions
      token={token}
      invitation={{
        workspace: preview.workspaceName,
        email: preview.email,
        role: preview.role,
      }}
      signedIn={user?.email ?? null}
      terms={setup?.terms ?? null}
    />
  );
}
