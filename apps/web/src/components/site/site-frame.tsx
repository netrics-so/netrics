import Link from "next/link";
import type { ReactElement, ReactNode } from "react";

import type { MeResponse } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { Logo } from "@netrics/ui/components/logo";
import { PAGE_SCROLL_CONTAINER } from "@netrics/ui/components/page";

import { AccountMenu } from "@/components/shell/account-menu";
import { SignedOutVisit } from "@/components/shell/session-notices";
import { ShellBar, ShellContent } from "@/components/shell/shell-frame";
import { SkipLink } from "@/components/shell/skip-link";
import { homeHref, loginHref } from "@/lib/entry-links";
import { getT } from "@/lib/i18n/server";

export interface SiteFrameProps {
  /** The person signed in (getCurrentMe), or null for a visitor. */
  me: MeResponse | null;
  /**
   * The request is known to be signed out (no session cookie, or a 401;
   * getCurrentSession). Only then does the frame end an earlier
   * session's notices: a null `me` because the API could not be asked
   * keeps them.
   */
  signedOut?: boolean;
  children: ReactNode;
  /** "Back to the app" for a signed-in person; false leaves it out. */
  back?: boolean;
}

/**
 * The frame of the pages outside a workspace (spec "The site frame"):
 * account, status and the pairing page. The shell's top bar without the
 * area switcher and search, and its content container without a menu
 * beside it, so a signed-in person stays in something recognisably the
 * app and gets back with one press.
 *
 * - The bar: the logo (a link to `/`), the ghost Button "Back to the
 *   app" (`/`, which opens the person's workspace; not for a visitor, nor
 *   with `back={false}`), and at the end the shell's AccountMenu, or a
 *   secondary Button "Sign in" for a visitor. Below 720 px the bar is the
 *   logo and the avatar, and "Back to the app" is the account menu's
 *   first item.
 * - Under it the shell's content container (both top corners rounded),
 *   which scrolls and holds the page's `Page`.
 * - Results are said by OutsideShellNotices (the root layout's bottom
 *   bar, at every width: there is no search pill here). A visitor known
 *   to be signed out gets no notice of a session that ended
 *   (SignedOutVisit).
 *
 * It asks the API for the person only (the caller's getCurrentMe) and
 * renders no workspace data.
 */
export async function SiteFrame({
  me,
  signedOut = false,
  children,
  back = true,
}: SiteFrameProps): Promise<ReactElement> {
  const [t, shell] = await Promise.all([getT("site"), getT("shell")]);
  const backToApp =
    me && back ? { href: homeHref(), label: t("backToApp") } : undefined;
  return (
    <div
      data-testid="site-frame"
      className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background font-sans text-sm text-ink antialiased [--menu-width:232px]"
    >
      <SkipLink label={shell("skipToContent")} />
      <ShellBar>
        <div className="flex min-w-0 items-center pl-5 max-phone:pl-0">
          {/* The lockup at the shell's size, the symbol on phones (the
              brand's minimum sizes and clear space: Logo, top-bar.tsx). */}
          <Link
            href={homeHref()}
            className="flex min-w-0 items-center rounded-control outline-none focus-visible:focus-ring"
          >
            <Logo
              variant="horizontal"
              label={shell("brand")}
              className="w-31.5 max-phone:hidden"
            />
            <Logo
              variant="symbol"
              label={shell("brand")}
              className="w-9.5 phone:hidden"
            />
          </Link>
        </div>
        <div className="flex min-w-0 items-center max-phone:hidden">
          {backToApp ? (
            <Button variant="ghost" icon="chevron-left" asChild>
              <Link href={backToApp.href}>{backToApp.label}</Link>
            </Button>
          ) : null}
        </div>
        <div className="min-w-0" />
        <div className="flex min-w-0 items-center justify-end gap-2">
          {me ? (
            <AccountMenu
              userName={me.user.displayName}
              language={me.user.locale}
              {...(backToApp ? { back: backToApp } : {})}
            />
          ) : (
            <Button variant="secondary" asChild>
              <Link href={loginHref()}>{t("signIn")}</Link>
            </Button>
          )}
        </div>
      </ShellBar>
      <ShellContent corners="both" className={PAGE_SCROLL_CONTAINER}>
        {children}
      </ShellContent>
      <SignedOutVisit
        session={me ? "signed-in" : signedOut ? "signed-out" : "unknown"}
      />
    </div>
  );
}
