"use client";

import Link from "next/link";
import { createContext, useContext, type ComponentProps } from "react";

/*
 * Navigation inside the Data & measures page. Its lists are whole on the
 * client, so a tab, a row's preview or editor and the way back change the
 * URL without asking the server: `history.pushState` / `replaceState`,
 * which Next.js takes over (useSearchParams follows, Back and Forward
 * restore the entry), so nothing waits, nothing flashes and no list is
 * thrown away. Each is still a real link: Cmd/Ctrl and middle clicks
 * open it elsewhere, and the leave guard asks before a dirty editor is
 * left by it.
 */

/**
 * Marks an entry the page pushed for an item it opened: closing that item
 * may go Back, the entry below is this page's.
 */
export const OPENED_HERE = "netricsDataOpened";

/** The current entry was pushed by this page for an item. */
export const openedHere = () =>
  typeof window !== "undefined" &&
  (window.history.state as Record<string, unknown> | null)?.[OPENED_HERE] ===
    true;

export type DataNav = {
  /** Opens a preview or editor (a new history entry); `rowId`: its row. */
  open(href: string, rowId?: string | null): void;
  /** Shows another list or state in place (no history entry). */
  show(href: string): void;
};

const outsidePage: DataNav = {
  open: (href) => window.location.assign(href),
  show: (href) => window.location.replace(href),
};

export const DataNavContext = createContext<DataNav>(outsidePage);

export const useDataNav = () => useContext(DataNavContext);

/**
 * A link followed in the page (`open`, or `show` with `replace`). It
 * passes on the props the DataTable and Base UI's menu items give it.
 */
export function InPageLink({
  href,
  rowId,
  replace = false,
  onFollow,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "replace" | "onNavigate"> & {
  href: string;
  rowId?: string;
  replace?: boolean;
  /** Follows it some other way (a tab: a pushed shallow URL change). */
  onFollow?: () => void;
}) {
  const nav = useDataNav();
  return (
    <Link
      href={href}
      prefetch={false}
      scroll={false}
      {...props}
      {...(rowId ? { "data-row-id": rowId } : {})}
      // A plain click only (Next.js leaves the others to the browser).
      onNavigate={(event) => {
        event.preventDefault();
        if (onFollow) onFollow();
        else if (replace) nav.show(href);
        else nav.open(href, rowId ?? null);
      }}
    />
  );
}
