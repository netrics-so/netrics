import type { Metadata } from "next";

import { ConfirmLanding } from "@/components/entry/confirm-landing";
import { getCurrentMe } from "@/lib/current-user";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("confirmAddress");
  return { title: `${t("title")} · netrics` };
}

/**
 * The confirmation link's page (spec "Confirm your address"): the mail's
 * button leads here, to the web app, not to the API, and opening it
 * confirms nothing; the person presses "Confirm address", which posts the
 * token (components/entry/confirm-landing.tsx). Signed in or not.
 *
 * The URL holds the token: next.config.ts serves this route with
 * `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. The token
 * goes from the query to the landing's props and from there into the
 * request's body only; once the press is answered the history entry is
 * replaced without it. Without a token: the page for a link that no
 * longer works.
 */
export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const me = await getCurrentMe();
  return (
    <ConfirmLanding
      token={typeof token === "string" && token !== "" ? token : null}
      signedIn={me ? me.user.email : null}
    />
  );
}
