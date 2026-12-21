import type { ReactElement, ReactNode, Ref } from "react";

import { Banner } from "@netrics/ui/components/banner";

/*
 * The page's block inside the entry frame (spec "The entry frame"): the
 * title (the page's one h1, 28 px, 24 px on phones), one sentence under
 * it, at most one Banner for what belongs to no field, the form, and one
 * line of quiet links. No border, card or shadow: the frame's pane is
 * the card. A finished state replaces the form as a `PageState` at
 * heading level 1, in place of this block. No hooks: it works in a
 * server page and inside a client form alike.
 */

/** A link in an entry page's quiet line, or a field's own link ("Forgot password?"). */
export const ENTRY_LINK =
  "rounded-small font-[560] text-ink underline underline-offset-2 outline-none focus-visible:focus-ring";

export function EntryBlock({
  title,
  description,
  banner,
  children,
  links,
}: {
  /** The page's h1. */
  title: string;
  /** One sentence under the title. */
  description?: ReactNode;
  /** The one Banner above the fields (EntryBanner), when there is one. */
  banner?: ReactNode;
  /** The form. */
  children: ReactNode;
  /** One line of quiet links under the form ("No account yet? Create one"). */
  links?: ReactNode;
}): ReactElement {
  return (
    <div data-testid="entry-block" className="flex min-w-0 flex-col">
      <h1 className="m-0 text-2xl leading-8 font-semibold tracking-[-0.02em] text-balance break-words hyphens-auto text-ink phone:text-[28px] phone:leading-9">
        {title}
      </h1>
      {description ? (
        <p className="m-0 mt-2 text-sm leading-5 break-words hyphens-auto text-ink-muted">
          {description}
        </p>
      ) : null}
      {banner ? <div className="mt-6 min-w-0">{banner}</div> : null}
      <div className="mt-6 min-w-0">{children}</div>
      {links ? (
        <p className="m-0 mt-6 text-sm leading-5 break-words text-ink-muted">
          {links}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The entry form's one Banner (useEntryForm's `formError`): an alert that
 * takes the focus when it appears (`bannerRef`), so a screen reader reads
 * it and the next Tab is the first field again.
 */
export function EntryBanner({
  message,
  bannerRef,
}: {
  message: string;
  bannerRef: Ref<HTMLDivElement>;
}): ReactElement {
  return (
    <Banner
      ref={bannerRef}
      tone="error"
      title={message}
      role="alert"
      tabIndex={-1}
      data-testid="entry-banner"
      className="outline-none focus-visible:focus-ring"
    />
  );
}
