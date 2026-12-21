import Link from "next/link";
import type { ReactElement, ReactNode } from "react";

import { EntryFrame } from "@netrics/ui/components/entry-frame";
import { Logo } from "@netrics/ui/components/logo";
import { cn } from "@netrics/ui/lib/cn";

import { ThemeSetting } from "@/components/shell/theme-setting";
import { homeHref, statusHref } from "@/lib/entry-links";
import { getT } from "@/lib/i18n/server";

import { EntryAccount } from "./entry-account";
import { ENTRY_LINK } from "./entry-block";

/**
 * The app's entry frame (spec "The entry frame"), around every page for a
 * person without a workspace (the `(entry)` route group's layout):
 *
 * - logo: the horizontal lockup, 132 px wide (the brand's minimum is
 *   110 px), a link to `/` named "netrics";
 * - brand pane: the name in tiles, paper on graphite, at most 60 % of the
 *   pane's width and never below the size at which a tile is the
 *   symbol's 28 px minimum, its last tile flipping once (motion-safe),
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
          className="-m-1 inline-flex rounded-small p-1 outline-none focus-visible:focus-ring"
        >
          <Logo variant="horizontal" label={t("logoLabel")} className="w-33" />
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
            <Link
              href={statusHref()}
              className={cn(ENTRY_LINK, "text-[13px] leading-5")}
            >
              {t("status")}
            </Link>
          </div>
        </>
      }
    >
      {children}
    </EntryFrame>
  );
}
