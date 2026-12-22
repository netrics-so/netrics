import Link from "next/link";
import type { Metadata } from "next";

import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";

import { NotFoundByPath } from "@/components/site/not-found-by-path";
import { SiteFrame } from "@/components/site/site-frame";
import { SurfaceNotFound } from "@/components/site/surface-not-found";
import { getCurrentSession } from "@/lib/current-user";
import { homeHref, loginHref } from "@/lib/entry-links";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("shell.notFound");
  return { title: `${t("title")} · netrics` };
}

/**
 * The app's not-found page (spec "Not found and errors outside the
 * shell"): an unknown URL, and a workspace the person is not a member of
 * (`requireMembership` calls `notFound()` in the workspace layout), get
 * the same page, so it does not tell the two apart. In the site frame:
 * "Back to the app" for a signed-in person, "Sign in" for a visitor.
 *
 * Which routes it catches: every URL that matches no route, and every
 * `notFound()` without a nearer `not-found.tsx`, TV mode's and the
 * Studio's (`…/tv`, `…/studio`) for an unknown dashboard or a non-member
 * included (plan "Boundary files"). The kiosk never calls `notFound()`.
 * On a screen surface's address (TV mode, the Studio, `/kiosk/…`) it
 * answers with SurfaceNotFound instead: "404" and one line, no frame and
 * no action, so a wall screen shows no admin chrome (NotFoundByPath;
 * dashboard-page-journey).
 *
 * It asks the API for nothing the request has not asked already: the
 * session is the root layout's (`getCurrentSession`, once per request),
 * and an API that cannot be asked gives `unknown`, which renders like a
 * visitor without ending the session's notices (SiteFrame's
 * `signedOut` is true only for a request known to be signed out).
 */
export default async function NotFound() {
  const [session, t, site] = await Promise.all([
    getCurrentSession(),
    getT("shell.notFound"),
    getT("site"),
  ]);
  return (
    <NotFoundByPath
      surface={<SurfaceNotFound />}
      page={
        <SiteFrame me={session.me} signedOut={session.state === "signed-out"}>
          <PageState
            kind="not-found"
            headingLevel={1}
            title={t("title")}
            description={t("description")}
            data-testid="not-found"
            action={
              session.me ? (
                <Button icon="chevron-left" asChild>
                  <Link href={homeHref()}>{site("backToApp")}</Link>
                </Button>
              ) : (
                <Button asChild>
                  <Link href={loginHref()}>{site("signIn")}</Link>
                </Button>
              )
            }
          />
        </SiteFrame>
      }
    />
  );
}
