import Link from "next/link";
import type { ReactElement, ReactNode } from "react";

import { EntryFrame } from "@netrics/ui/components/entry-frame";
import { Logo } from "@netrics/ui/components/logo";
import { TextLink } from "@netrics/ui/components/text-link";

import { ThemeSetting } from "@/components/shell/theme-setting";
import { homeHref, statusHref } from "@/lib/entry-links";
import { getT } from "@/lib/i18n/server";

import { EntryAccount } from "./entry-account";

/**
 * The app's entry frame (spec "The entry frame"), around every page for a
 * person without a workspace (the `(entry)` route group's layout):
 *
 * - logo: the horizontal lockup, 132 px wide with its clear space (the
 *   drawing 117 px; the brand's minimum is 110 px), its tile on the
 *   block's edge (`align="tile"`), a link to `/` named "netrics";
 * - brand pane: the name in tiles, paper on graphite, at most 60 % of the
 *   pane's width and never below the size at which a tile is the
 *   symbol's 28 px minimum (BRAND.md sets none for the board; this
 *   is our floor), its last tile flipping once (motion-safe),
 *   and the one sentence; hidden from assistive technology, so the
 *   sentence is never the page's description;
 * - footer: with `account`, "Signed in as {email}" and Sign out first;
 *   then the theme as a compact row and "Status".
 */
export async function EntryShell({
  children,
  account,
}: {
  children: ReactNode;
  account?: { email: string } | null;
}): Promise<ReactElement> {
  const t = await getT("entryFrame");
  return (
    <EntryFrame
      data-testid="entry-frame"
      logo={
        <Link
          href={homeHref()}
          data-testid="entry-logo"
          className="inline-flex rounded-small outline-none focus-visible:focus-ring"
        >
          <Logo
            variant="horizontal"
            align="tile"
            label={t("logoLabel")}
            className="w-33"
          />
        </Link>
      }
      brand={
        <>
          <Logo
            variant="board"
            tone="on-brand"
            flip
            data-testid="entry-board"
            className="w-[60%] max-w-[36rem] min-w-44"
          />
          <p className="m-0 mt-6 max-w-[min(60%,28rem)] min-w-44 text-center text-lg leading-7 text-balance">
            {t("brandSentence")}
          </p>
        </>
      }
      footer={
        <>
          {account ? <EntryAccount email={account.email} /> : null}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <ThemeSetting variant="row" />
            <TextLink size="small" asChild>
              <Link href={statusHref()}>{t("status")}</Link>
            </TextLink>
          </div>
        </>
      }
    >
      {children}
    </EntryFrame>
  );
}
