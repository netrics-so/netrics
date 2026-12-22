import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { getCurrentSession } from "@/lib/current-user";
import { loginHref } from "@/lib/entry-links";

/**
 * The Account page's segment: a signed-out visitor is sent to sign-in
 * (`/login`, without `next`, as before the rebuild) here, above the
 * page's `loading.tsx`, so the answer is a real 307 before anything is
 * streamed (a redirect inside the loading boundary would come as a 200
 * with a streamed redirect). The session is the cached one the (site)
 * layout already read: no extra request.
 *
 * An unknown session (the API could not be asked) is not signed out: it
 * passes on to the page, which shows its error state ("Your account
 * could not be read") inside the site frame, as it did before.
 */
export default async function AccountLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getCurrentSession();
  if (session.state === "signed-out") redirect(loginHref());
  return children;
}
