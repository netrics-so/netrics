"use client";

import type { ReactNode } from "react";

import { Banner } from "@netrics/ui/components/banner";

/** The page's own note, as the slot shows it. */
export type PageNote = {
  tone: "error" | "warning" | "info";
  title: string;
} | null;

/*
 * The installed App Portfolio's ONE Banner (packages/ui: at most one
 * Banner per page; as the theme editor's single banner slot). Each tab
 * renders the slot first, under the tabs, and hands it the Banner of its
 * own that needs the person now; the page's note is the fallback.
 *
 * Priority, highest first:
 *   1. a save conflict (Products: someone changed the links meanwhile);
 *   2. an error the person must act on now (Apps: applying failed);
 *   3. the plan read again (Apps: the review was reloaded);
 *   4. the page's lock note (no baseline, an update first, an update with
 *      unpublished drafts): the Apps tab's choices are held;
 *   5. the page's info note (the app slides follow an update).
 * A tab picks among 1 to 3 (`urgent`). When one of them stands, the
 * page's note is not lost: it follows as one quiet line under it.
 */
export function BannerSlot({
  note,
  urgent = null,
}: {
  note: PageNote;
  /** The tab's own Banner that outranks the page's note; null: none. */
  urgent?: ReactNode;
}) {
  if (urgent)
    return (
      <>
        {urgent}
        {note ? (
          <p
            className="m-0 text-[13px] leading-5 text-ink-muted"
            data-testid="install-note-line"
          >
            {note.title}
          </p>
        ) : null}
      </>
    );
  return note ? (
    <Banner tone={note.tone} title={note.title} data-testid="install-note" />
  ) : null;
}
