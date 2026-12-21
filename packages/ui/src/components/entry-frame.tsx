import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

export type EntryFrameProps = {
  /** The form pane's logo (a link home): at its top, or in the band below `narrow`. */
  logo: ReactNode;
  /** The page's block: its title, sentence, Banner, form and links. */
  children: ReactNode;
  /** Quiet controls at the form pane's bottom (theme, status, who is signed in). */
  footer?: ReactNode;
  /** The brand pane's content, drawn from `narrow` up on the brand's graphite. */
  brand: ReactNode;
  /**
   * Makes the brand pane a complementary landmark with this name. Without
   * it (the default) the pane is hidden from assistive technology: it
   * repeats nothing the page needs.
   */
  brandLabel?: string;
} & NativeAttributes;

/**
 * The ground of a brand surface: the brand's graphite in both themes,
 * text in paper at 70 % (BRAND.md "Colour"), the way a dashboard surface
 * is dark whatever the theme. EntryFrame's brand pane is one; the
 * gallery shows the logo on it. The only place besides Logo that reads
 * the `--brand-*` tokens (brand.test.ts).
 */
export function BrandSurface({
  as: Element = "div",
  inert,
  children,
  className,
  ...native
}: {
  /** aside: a complementary landmark (name it with aria-label). */
  as?: "div" | "aside";
  /** Nothing inside takes the focus or a click (a decorative surface). */
  inert?: boolean;
  children: ReactNode;
  /** Layout only (size, padding, placement), never colour. */
  className?: string;
} & NativeAttributes) {
  return (
    <Element
      data-slot="brand-surface"
      {...native}
      inert={inert}
      className={cn(
        "bg-(--brand-graphite) text-(color:--brand-paper)/70",
        className,
      )}
    >
      {children}
    </Element>
  );
}

/**
 * The frame of a page for a person without a workspace (spec "The entry
 * frame"): sign in, create account, confirm address, password reset,
 * first setup, invitation, name your workspace. No text of its own.
 *
 * The logo, the block and the footer share one column (the block's
 * width), so their edges line up at every width; a logo drawn with
 * `align="tile"` puts its tile on that edge.
 *
 * - From `narrow` (1,020 px): two panes of the window's full height, no
 *   outer margin. The form pane at the start (surface, 34 rem, 48 px
 *   inline padding) holds the logo 40 px from its top, the block
 *   (24 rem) starting at a fixed 22 % of the window's height, so the
 *   title stays put when the form grows or an error appears, and the
 *   footer at its bottom. The brand pane takes the rest: graphite in both
 *   themes (in the dark theme a hairline in the line token marks its edge
 *   against the form pane, whose surface is close to graphite), its
 *   content centred a little above the middle,
 *   `aria-hidden` and inert (nothing in it to tab to) unless `brandLabel`.
 * - 720 to 1,019 px: one column, a 64 px band with the logo, the block
 *   26 rem wide and centred, 96 px below the band, the footer at the
 *   bottom of the window or after the block. The brand pane is not drawn.
 * - Below 720 px: 16 px side padding, a 56 px band, the block full width
 *   32 px below it, the footer after it.
 *
 * The form pane is the one `<main>` and scrolls on its own; its scroll
 * padding keeps a focused field and the button under it in view (the
 * on-screen keyboard, a phone's short window). A server component.
 */
export function EntryFrame({
  logo,
  children,
  footer,
  brand,
  brandLabel,
  ...native
}: EntryFrameProps) {
  // The block's column: the logo, the block and the footer share it, so
  // the logo's tile, the title, the fields and the footer's ends line up.
  const column =
    "w-full min-w-0 phone:mx-auto phone:max-w-[26rem] narrow:mx-0 narrow:w-[24rem] narrow:max-w-full";
  const brandPane =
    "hidden min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden px-12 pt-12 pb-[12dvh] narrow:flex";
  return (
    <div
      {...native}
      data-slot="entry-frame"
      className="grid h-dvh min-h-0 grid-cols-[minmax(0,1fr)] overflow-hidden bg-surface text-ink narrow:grid-cols-[34rem_minmax(0,1fr)]"
    >
      <main
        data-slot="entry-frame-form"
        className={cn(
          "flex h-dvh min-h-0 min-w-0 scroll-pt-16 scroll-pb-24 flex-col overflow-y-auto overscroll-contain bg-surface px-4 phone:px-8 narrow:px-12",
          // In the dark theme the surface and the brand's graphite are
          // close: a hairline in the line token marks the edge.
          "narrow:dark:border-e narrow:dark:border-line",
        )}
      >
        <div
          data-slot="entry-frame-logo"
          className={cn(
            "flex h-14 shrink-0 items-center phone:h-16 narrow:h-auto narrow:min-h-[22dvh] narrow:items-start narrow:pt-10 narrow:pb-8",
            column,
          )}
        >
          {logo}
        </div>
        <div
          data-slot="entry-frame-block"
          className={cn("mt-8 flex flex-col phone:mt-24 narrow:mt-0", column)}
        >
          {children}
        </div>
        {footer ? (
          <div
            data-slot="entry-frame-footer"
            className={cn(
              "mt-auto flex shrink-0 flex-col gap-3 pt-12 pb-8 phone:pb-10",
              column,
            )}
          >
            {footer}
          </div>
        ) : null}
      </main>
      {brandLabel ? (
        <BrandSurface
          as="aside"
          data-slot="entry-frame-brand"
          aria-label={brandLabel}
          className={brandPane}
        >
          {brand}
        </BrandSurface>
      ) : (
        <BrandSurface
          data-slot="entry-frame-brand"
          className={brandPane}
          aria-hidden="true"
          inert
        >
          {brand}
        </BrandSurface>
      )}
    </div>
  );
}
