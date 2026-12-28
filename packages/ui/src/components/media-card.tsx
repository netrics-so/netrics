"use client";

import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { oneCallerElement } from "#lib/caller-element";
import { cn } from "#lib/cn";
import { describedBy } from "#lib/disabled-reason";
import { FOCUSABLE } from "#lib/focusable";
import type { NativeAttributes } from "#lib/native";

import { mergeChildProps } from "./button";
import { RowMenu } from "./data-table-menu";
import { Icon } from "./icon";

/** A bare link in the footer, 44 px high on phones (Buttons are anyway). */
const FOOTER_LINK_TARGETS = "max-phone:[&_a:not([data-slot=button])]:min-h-11";

/*
 * A card with a picture (a slide thumbnail, a theme preview) above its
 * title, for a grid of things that each have a page: dashboards, themes,
 * templates. DataTable's row rule, for a card: the title is the card's
 * one link, stretched over the whole card (its ::after), so a click
 * anywhere follows it; the actions live only in the card's menu, a
 * separate tab stop above the link. Badges, the description and the
 * media sit under the stretched link: text and pictures only.
 */

type MenuProps =
  | {
      /** DropdownMenuItems: the card's actions. */
      menu: ReactNode;
      /** The menu button's name: "Actions for {name}". */
      menuLabel: string;
    }
  | { menu?: undefined; menuLabel?: undefined };

export type MediaCardProps = {
  /** The picture at the top: a SlideThumbnail, a theme preview. */
  media: ReactNode;
  /**
   * The card's heading; its link's name. Wraps to two lines at most,
   * hyphenated in the page's language; the rest is cut, kept whole in the
   * link's name and shown as its title on hover (a native title does not
   * show on keyboard focus).
   */
  title: string;
  /**
   * The link element, without children: `<Link href="…" />`. The title
   * is rendered inside it and it is stretched over the card. Without it
   * the title is plain text.
   */
  render?: ReactElement;
  /** A line under the title ("Changed 5 minutes ago"). Not interactive. */
  description?: ReactNode;
  /** StatusChips, on a line of their own under the title. Not interactive. */
  badges?: ReactNode;
  /** One action at the card's foot, for a card without a link ("Customize"). */
  footer?: ReactNode;
  /**
   * The card cannot be opened: no link; with `render` the title is a
   * dimmed link that cannot be followed (role="link", aria-disabled). As
   * on CardLink: with `disabledReason` it stays in the tab order, alone it
   * leaves it. The menu and footer stay.
   */
  disabled?: boolean;
  /**
   * Why it is disabled, with `disabled`: shown inside the card and
   * describing it. Without `disabled`, ignored.
   */
  disabledReason?: string;
  /** The title's heading level: 3 under a page's or a Section's heading. */
  headingLevel?: 2 | 3 | 4;
  /**
   * The card is the current choice of a set (the chosen image in a
   * library): ringed in the accent, `data-selected`. Its `render` is then
   * a `<button type="button" aria-pressed>` that chooses it; the pressed
   * state is the button's, the ring only shows it.
   */
  selected?: boolean;
} & MenuProps &
  NativeAttributes;

/**
 * The link (or the disabled title) stretched over the card, ringed on
 * focus. At the start, as the lines under it, also on a button (which
 * centres its text by default).
 */
const STRETCHED = cn(
  "block min-w-0 text-start text-inherit no-underline outline-none",
  "after:absolute after:inset-0 after:rounded-card after:content-['']",
  "focus-visible:after:focus-ring",
);

/**
 * A card whose title is its one link, with a picture, badges, a
 * description and a menu of actions. The link may be a pressable button
 * instead (`render={<button type="button" aria-pressed />}`): a choice
 * among cards that is made and done in one press (Choose image), with
 * `selected` on the current one. An `<article>` named by its title,
 * ready to sit in a CardGrid's `<li>`. Native attributes reach the
 * article.
 */
export function MediaCard({
  media,
  title,
  render,
  description,
  badges,
  menu,
  menuLabel,
  footer,
  disabled = false,
  disabledReason,
  headingLevel = 3,
  selected = false,
  "aria-describedby": ownDescribedBy,
  ...native
}: MediaCardProps) {
  const base = useId();
  const titleId = `${base}title`;
  const reason = disabled ? disabledReason : undefined;
  const reasonId = reason ? `${base}reason` : undefined;
  const Heading = `h${headingLevel}` as const;
  const linked = !!render && !disabled;
  const ref = useRef<HTMLElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  // Whether the title is cut after its two lines: measured when the card
  // is pointed at or takes the focus (as Truncate), then the link carries
  // the whole title as its tooltip.
  const [cut, setCut] = useState(false);
  const measure = () => {
    const element = textRef.current;
    if (element) setCut(element.scrollHeight > element.clientHeight + 1);
  };
  // The menu mounts on first use, as a table row's (RowMenu): a grid of
  // 200 cards does not mount 200 menus up front.
  const [menuLive, setMenuLive] = useState(false);
  const wake = menu && !menuLive ? () => setMenuLive(true) : undefined;
  // Synchronously: the press that follows must land on the real button.
  const wakeNow = wake ? () => flushSync(wake) : undefined;

  useEffect(() => {
    // Under the stretched link a control could not be clicked: only the
    // menu and the footer may hold one.
    if (process.env.NODE_ENV === "production" || !linked) return;
    const stray = [...(ref.current?.querySelectorAll(FOCUSABLE) ?? [])].filter(
      (element) =>
        element.getAttribute("data-slot") !== "media-card-link" &&
        !element.closest(
          '[data-slot="media-card-menu"], [data-slot="media-card-footer"]',
        ),
    );
    if (stray.length > 0)
      console.error(
        "MediaCard: media, badges or description hold a control while the card has a link; the link covers it. Put actions in `menu` or `footer`.",
      );
  });

  // Two lines at most, at words, hyphenated in the page's language (a
  // word wider than the line breaks inside); the DOM keeps it whole.
  const text = (
    <span
      ref={textRef}
      data-slot="media-card-title"
      className="line-clamp-2 break-words [hyphenate-limit-chars:8_4_4] hyphens-auto"
    >
      {title}
    </span>
  );
  let heading: ReactNode = text;
  if (linked) {
    const element = oneCallerElement(render, "MediaCard's render");
    const merged = mergeChildProps(
      { "data-slot": "media-card-link", title: cut ? title : undefined },
      element.props,
    );
    merged.className = cn(
      STRETCHED,
      element.props.className as string | undefined,
    );
    heading = cloneElement(element, merged, text);
  } else if (disabled && render) {
    heading = (
      // As CardLink: with its reason it stays in the tab order, so a
      // keyboard user reaches it and hears why; alone it leaves it.
      <span
        role="link"
        aria-disabled="true"
        tabIndex={reason ? 0 : undefined}
        aria-describedby={reasonId}
        title={cut ? title : undefined}
        data-slot="media-card-link"
        className={cn(STRETCHED, "cursor-not-allowed")}
      >
        {text}
      </span>
    );
  }

  return (
    <article
      {...native}
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={describedBy(ownDescribedBy, reasonId)}
      data-slot="media-card"
      data-disabled={disabled ? "true" : undefined}
      data-selected={selected ? "true" : undefined}
      onPointerEnter={() => {
        measure();
        wakeNow?.();
      }}
      onFocus={() => {
        measure();
        wake?.();
      }}
      className={cn(
        "group/card relative isolate flex h-full min-w-0 flex-col rounded-card ring-1 ring-line ring-inset",
        "transition-[box-shadow,background-color] duration-fast ease-standard",
        disabled ? "bg-subtle" : "bg-surface",
        linked && "cursor-pointer hover:bg-subtle hover:ring-line-strong",
        selected &&
          "ring-[1.5px] ring-accent hover:bg-surface hover:ring-accent",
      )}
    >
      <div
        data-slot="media-card-media"
        className={cn("min-w-0 p-2 pb-0", disabled && "opacity-60")}
      >
        {media}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 px-4 pt-3 pb-4">
        <div className="flex min-w-0 items-start gap-2">
          <Heading
            id={titleId}
            className={cn(
              "m-0 min-w-0 flex-1 text-sm leading-5 font-semibold",
              disabled ? "text-ink-muted" : "text-ink",
            )}
          >
            {heading}
          </Heading>
          {menu ? (
            <div
              data-slot="media-card-menu"
              className={cn(
                // Above the stretched link; its 40 px button centred on
                // the title's first line, taking no more height than it.
                "relative z-[1] -my-2.5 -me-2 inline-flex shrink-0",
                "transition-opacity duration-fast ease-standard",
                // Quiet until the card is pointed at or focused, where a
                // pointer can hover; always shown on touch screens.
                "[@media(hover:hover)]:opacity-0 group-hover/card:opacity-100",
                "group-focus-within/card:opacity-100 has-[[aria-expanded=true]]:opacity-100",
              )}
            >
              <RowMenu
                live={menuLive}
                onLive={() => setMenuLive(true)}
                label={menuLabel!}
              >
                {() => menu}
              </RowMenu>
            </div>
          ) : null}
        </div>
        {badges ? (
          <div
            data-slot="media-card-badges"
            className="flex max-w-full min-w-0 flex-wrap items-center gap-1.5"
          >
            {badges}
          </div>
        ) : null}
        {description ? (
          <div className="min-w-0 text-[13px] leading-[18px] break-words hyphens-auto text-ink-muted">
            {description}
          </div>
        ) : null}
        {reason ? (
          <div className="mt-1 flex items-start gap-1.5 text-[13px] leading-[18px] break-words hyphens-auto text-ink">
            <Icon name="info" size={14} className="mt-0.5 text-ink-muted" />
            <span id={reasonId} className="min-w-0">
              {reason}
            </span>
          </div>
        ) : null}
      </div>
      {footer ? (
        <div
          data-slot="media-card-footer"
          className={cn(
            "relative z-[1] flex flex-wrap items-center justify-end gap-2 border-t border-line-soft px-4 py-3",
            // 44 px touch targets on phones: Buttons (a link with asChild
            // too) are 44 px there on their own (#1185); a bare link in
            // the footer gets the height here.
            FOOTER_LINK_TARGETS,
          )}
        >
          {footer}
        </div>
      ) : null}
    </article>
  );
}
