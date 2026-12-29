"use client";

import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";

import { Banner } from "@netrics/ui/components/banner";

/** A note, as the slots show it. */
export type PageNote = {
  tone: "error" | "warning" | "info";
  title: string;
} | null;

/*
 * The installed App Portfolio's ONE Banner (packages/ui: at most one
 * Banner per page; as the theme editor's single banner slot), in two
 * places that never both hold a Banner:
 *
 * - above the tabs (PageNoteSlot), a note about the whole page: the
 *   install cannot change at all (`unavailable`), or the app slides
 *   follow an update (`appsFollow`);
 * - under the tabs, first in the shown tab (BannerSlot), what concerns
 *   that tab: a Banner of its own that needs the person now, else a note
 *   about it alone (the Apps tab's lock: `updateFirst`, `unpublished`).
 *
 * Priority, highest first:
 *   1. a save conflict (Products: someone changed the links meanwhile);
 *   2. an error the person must act on now (Apps: applying failed);
 *   3. the plan read again (Apps: the review was reloaded);
 *   4. the install cannot change (`unavailable`, page-wide);
 *   5. the Apps tab's lock (`updateFirst`, `unpublished`, Apps only);
 *   6. the app slides follow an update (`appsFollow`, page-wide info).
 * Only one note stands at a time (installNote), so 4 to 6 never meet.
 * When one of 1 to 3 stands, the note it outranks is still told: one
 * quiet line, announced when it appears.
 */

/** Whether the shown tab holds a Banner of its own (1 to 3). */
const TabBanner = createContext<(holds: boolean) => void>(() => {});

/**
 * Above the tabs: the page-wide note as the page's Banner, or, while the
 * shown tab holds a Banner of its own, as one quiet line.
 */
export function PageNoteSlot({
  note,
  children,
}: {
  note: PageNote;
  /** The page under the slot: the tabs and the shown tab. */
  children: ReactNode;
}) {
  const [tabHolds, setTabHolds] = useState(false);
  return (
    <TabBanner.Provider value={setTabHolds}>
      {note ? (
        tabHolds ? (
          <QuietLine text={note.title} />
        ) : (
          <Banner
            tone={note.tone}
            title={note.title}
            data-testid="install-note"
          />
        )
      ) : null}
      {children}
    </TabBanner.Provider>
  );
}

/**
 * First in the shown tab: its own Banner (`urgent`, 1 to 3) or its note
 * (5). It tells the page's slot whether it holds an urgent one.
 */
export function BannerSlot({
  note,
  urgent = null,
}: {
  /** A note about this tab alone; null: none. */
  note: PageNote;
  /** The tab's own Banner that outranks every note; null: none. */
  urgent?: ReactNode;
}) {
  const report = useContext(TabBanner);
  const holds = urgent !== null && urgent !== undefined && urgent !== false;
  // Before the browser paints: the page's note gives way in the frame
  // the tab's Banner first shows in, never one frame with both.
  useLayoutEffect(() => {
    report(holds);
    return () => report(false);
  }, [report, holds]);
  if (holds)
    return (
      <>
        {urgent}
        {note ? <QuietLine text={note.title} /> : null}
      </>
    );
  return note ? (
    <Banner tone={note.tone} title={note.title} data-testid="install-note" />
  ) : null;
}

/** An outranked note: one quiet line, announced when it appears. */
function QuietLine({ text }: { text: string }) {
  return (
    <p
      role="status"
      className="m-0 text-[13px] leading-5 text-ink-muted"
      data-testid="install-note-line"
    >
      {text}
    </p>
  );
}
