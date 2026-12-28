"use client";

import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { cloneElement, useId, type ReactElement, type ReactNode } from "react";

import { oneCallerElement } from "#lib/caller-element";
import type { ChoiceValueProps } from "#lib/choice";
import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { HELD_RADIO, ReasonLine } from "#lib/reason-line";

import { mergeChildProps } from "./button";
import { FIELD_LABEL, useFieldMessages } from "./field-message";
import { Icon } from "./icon";

/*
 * Cards: a bordered surface on the page's white (spec "Visual language":
 * hairline borders, no shadow, 16 px radius). Three forms share one look:
 *
 * - Card: a panel with an optional head (title, description, actions) and
 *   footer, such as a settings panel or the danger zone.
 * - CardLink: the whole card is one link (the connector grid of "Add
 *   source"); hover lifts the border, pressing scales it a hair.
 * - CardOptionGroup / CardOption: a radiogroup of cards in a form, the
 *   chosen one outlined in the accent with a filled circle.
 *
 * The border is an inset ring, so the selected state can thicken it
 * without moving the content (Card draws its ring on a layer above the
 * content, so the footer's band cannot cover it).
 */

/** The card surface every form shares. */
const SURFACE = "min-w-0 rounded-card bg-surface ring-1 ring-line ring-inset";

/** Space-separated ids, the caller's first; undefined when none. */
function joinIds(...ids: (string | undefined)[]): string | undefined {
  const joined = ids.filter(Boolean).join(" ");
  return joined || undefined;
}

/** The icon tile of a link or option card (as EmptyState's, 40 px). */
function IconTile({ children }: { children: ReactNode }) {
  return (
    <span
      data-slot="card-icon"
      className="grid size-10 shrink-0 place-items-center rounded-control bg-subtle text-ink ring-1 ring-line-soft ring-inset"
    >
      {children}
    </span>
  );
}

export type CardTone = "default" | "danger";

export type CardProps = {
  /** A heading that also names the card (a <section>). */
  title?: string;
  /** One or two lines under the title. */
  description?: string;
  /** Controls for the whole card, at the right of its head. */
  actions?: ReactNode;
  /** A row of buttons under the body, on a quieter band. */
  footer?: ReactNode;
  children?: ReactNode;
  /** "danger": the danger zone (destructive actions of a settings page). */
  tone?: CardTone;
  /** "div" keeps a titled card out of the region list (a card in a card). */
  as?: "section" | "div";
  /** The title's heading level: 3 under a page's or a Section's heading. */
  headingLevel?: 2 | 3 | 4;
  /** Layout only (grid placement, width), never the look. */
  className?: string;
} & NativeAttributes;

/**
 * A panel: bordered surface with an optional head and footer. With a
 * title it is a region named by it (an h3 by default: cards sit under a
 * page's or a Section's heading). A caller's aria-labelledby names it
 * instead.
 */
export function Card({
  title,
  description,
  actions,
  footer,
  children,
  tone = "default",
  as,
  headingLevel = 3,
  className,
  "aria-labelledby": ownLabelledBy,
  ...native
}: CardProps) {
  const headingId = useId();
  const Heading = `h${headingLevel}` as const;
  const region = (as ?? (title ? "section" : "div")) === "section" && !!title;
  const danger = tone === "danger";
  const head =
    title || description || actions ? (
      <div
        data-slot="card-head"
        className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3"
      >
        {title || description ? (
          <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
            {title ? (
              <Heading
                id={headingId}
                className={cn(
                  "m-0 text-[15px] leading-6 font-semibold tracking-[-0.005em] break-words hyphens-auto",
                  danger ? "text-bad" : "text-ink",
                )}
              >
                {title}
              </Heading>
            ) : null}
            {description ? (
              <p className="m-0 max-w-prose text-[13px] leading-5 break-words hyphens-auto text-ink-muted">
                {description}
              </p>
            ) : null}
          </div>
        ) : null}
        {actions ? (
          <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        ) : null}
      </div>
    ) : null;
  const body = (
    <>
      <div className="flex min-w-0 flex-col gap-4 p-5">
        {head}
        {children}
      </div>
      {footer ? (
        <div
          data-slot="card-footer"
          className={cn(
            "flex flex-wrap items-center justify-end gap-2 rounded-b-card border-t bg-subtle px-5 py-3",
            danger
              ? "border-[color-mix(in_srgb,var(--bad)_28%,var(--line))]"
              : "border-line-soft",
          )}
        >
          {footer}
        </div>
      ) : null}
    </>
  );
  const props = {
    ...native,
    "data-slot": "card",
    "data-tone": tone,
    // The border is drawn by a layer over the content: an inset ring on
    // the card itself would sit under the footer's band and vanish there.
    className: cn(
      "relative flex min-w-0 flex-col rounded-card bg-surface",
      "after:pointer-events-none after:absolute after:inset-0 after:rounded-card after:ring-1 after:ring-inset",
      danger
        ? "after:ring-[color-mix(in_srgb,var(--bad)_40%,var(--line))]"
        : "after:ring-line",
      className,
    ),
  };
  return region ? (
    <section {...props} aria-labelledby={ownLabelledBy ?? headingId}>
      {body}
    </section>
  ) : (
    <div {...props} aria-labelledby={ownLabelledBy}>
      {body}
    </div>
  );
}

export type CardLinkProps = {
  /**
   * The link element, without children: `<Link href="…" />` or
   * `<a href="…" />`. The card's content is rendered inside it.
   */
  render: ReactElement;
  /** A glyph or logo, shown in a tile at the start. */
  icon?: ReactNode;
  title: string;
  description?: string;
  /**
   * Cuts the description to two lines (a grid of cards whose
   * descriptions differ in length). Cut by CSS only: the whole text stays
   * the link's content for assistive technology, and its title shows it
   * on hover.
   */
  clampDescription?: boolean;
  /**
   * StatusChips on a line of their own under the title, the same place on
   * every card of a grid whatever the title's length (a state, "Preview").
   * Not interactive: they sit inside the link.
   */
  badges?: ReactNode;
  /**
   * Content at the card's trailing edge, such as a StatusChip. Not
   * interactive: it sits inside the link (no button or link in it).
   */
  trailing?: ReactNode;
  /**
   * The card cannot be followed: a dimmed link (role="link",
   * aria-disabled) without href. As on Button: with `disabledReason` it
   * stays in the tab order, alone it leaves it.
   */
  disabled?: boolean;
  /**
   * Why it is disabled, with `disabled`: shown inside the card (no
   * tooltip: the card has room for it) and its description, read once
   * (not part of its name). Without `disabled` it is not shown, and an
   * error in development says so.
   */
  disabledReason?: string;
  /** Layout only (grid placement), never the look. */
  className?: string;
} & NativeAttributes;

/** A card that is one link as a whole, such as a connector to add. */
export function CardLink({
  render,
  icon,
  title,
  description,
  trailing,
  clampDescription = false,
  badges,
  disabled = false,
  disabledReason,
  className,
  "aria-describedby": ownDescribedBy,
  ...native
}: CardLinkProps) {
  const base = useId();
  const reason = disabled ? disabledReason : undefined;
  const reasonId = reason ? `${base}reason` : undefined;
  if (
    disabledReason !== undefined &&
    !disabled &&
    process.env.NODE_ENV !== "production"
  )
    console.error(
      "CardLink: `disabledReason` without `disabled` is not shown; pass both, or neither.",
    );
  const content = (
    <>
      {icon ? <IconTile>{icon}</IconTile> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* Title and trailing share a line and wrap as a pair, so the
            description below keeps the card's full width on a phone. */}
        <span className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <span
            className={cn(
              "min-w-0 text-sm leading-5 font-semibold break-words hyphens-auto",
              disabled ? "text-ink-muted" : "text-ink",
            )}
          >
            {title}
          </span>
          {trailing ? (
            <span className="flex max-w-full min-w-0 items-center">
              {trailing}
            </span>
          ) : null}
        </span>
        {badges ? (
          <span
            data-slot="card-link-badges"
            className="flex max-w-full min-w-0 flex-wrap items-center gap-1.5 py-0.5"
          >
            {badges}
          </span>
        ) : null}
        {description ? (
          <span
            className={cn(
              "text-[13px] leading-[18px] break-words hyphens-auto text-ink-muted",
              clampDescription && "line-clamp-2",
            )}
            {...(clampDescription ? { title: description } : {})}
          >
            {description}
          </span>
        ) : null}
        {reason ? (
          // Out of the link's name (it is named by its content): the
          // reason is its description only, so it is read once.
          <span
            aria-hidden="true"
            className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-[18px] break-words hyphens-auto text-ink"
          >
            <Icon name="info" size={14} className="mt-0.5 text-ink-muted" />
            <span id={reasonId} className="min-w-0">
              {reason}
            </span>
          </span>
        ) : null}
      </span>
    </>
  );
  const classes = "flex h-full items-start gap-3.5 p-4 text-start no-underline";

  if (disabled) {
    return (
      <div
        {...native}
        data-slot="card-link"
        role="link"
        aria-disabled="true"
        // With its reason it stays in the tab order, as a Button does: a
        // keyboard user reaches it and hears why.
        tabIndex={reason ? 0 : undefined}
        aria-describedby={joinIds(ownDescribedBy, reasonId)}
        className={cn(
          SURFACE,
          classes,
          "cursor-not-allowed bg-subtle outline-none focus-visible:focus-ring",
          className,
        )}
      >
        {content}
      </div>
    );
  }

  const element = oneCallerElement(render, "CardLink's render");
  const merged = mergeChildProps(
    {
      ...native,
      "aria-describedby": ownDescribedBy,
      "data-slot": "card-link",
    },
    element.props,
  );
  merged.className = cn(
    SURFACE,
    classes,
    "cursor-pointer outline-none",
    "transition-[box-shadow,background-color,scale] duration-fast ease-standard",
    "hover:bg-subtle hover:ring-line-strong",
    "motion-safe:active:scale-[0.99]",
    "focus-visible:focus-ring",
    className,
    element.props.className as string | undefined,
  );
  return cloneElement(element, merged, content);
}

const COLUMNS = {
  1: "grid-cols-1",
  2: "grid-cols-1 phone:grid-cols-2",
  3: "grid-cols-1 phone:grid-cols-2 narrow:grid-cols-3",
} as const;

export type CardOptionGroupProps = ChoiceValueProps & {
  /** The visible label above the cards; it names the radiogroup. */
  label: string;
  /** One line under the cards saying what the choice is for. */
  description?: string;
  /** What is wrong; replaces the description while set. */
  error?: string;
  /** The error's language when it is not the page's (`lang` on its text). */
  errorLang?: string;
  /** Every card disabled, the label dimmed. */
  disabled?: boolean;
  /** The choice shows but cannot be changed; still focusable. */
  readOnly?: boolean;
  /** For form submission (one hidden radio input per card). */
  name?: string;
  /** CardOptions. */
  children: ReactNode;
  /** Columns from the phone breakpoint up (3: from narrow); one on phones. */
  columns?: 1 | 2 | 3;
  /** Layout only, never the look. */
  className?: string;
} & NativeAttributes;

/**
 * A choice among a few options that each need a title, a line and maybe
 * an icon: a radiogroup of cards. Base UI gives the keyboard: Tab enters
 * at the chosen card, the arrow keys move and choose, skipping disabled
 * ones. Value, description, error, disabled, readOnly and name work as
 * on RadioGroup (README "Prop contracts").
 */
export function CardOptionGroup({
  label,
  value,
  defaultValue,
  onValueChange,
  description,
  error,
  errorLang,
  disabled,
  readOnly,
  name,
  children,
  columns = 2,
  className,
  "aria-describedby": ownDescribedBy,
  ...native
}: CardOptionGroupProps) {
  const base = useId();
  const labelId = `${base}label`;
  const { describedBy, invalid, messages } = useFieldMessages(
    {
      ...(description ? { description } : {}),
      ...(error ? { error } : {}),
      ...(errorLang ? { errorLang } : {}),
    },
    ownDescribedBy,
  );
  return (
    <div
      data-slot="card-option-field"
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
    >
      <div id={labelId} className={cn(FIELD_LABEL, disabled && "opacity-45")}>
        {label}
      </div>
      <RadioGroupPrimitive
        aria-labelledby={labelId}
        {...native}
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next) => onValueChange?.(next as string)}
        disabled={disabled}
        readOnly={readOnly}
        name={name}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        data-slot="card-option-group"
        className={cn("grid gap-3", COLUMNS[columns])}
      >
        {children}
      </RadioGroupPrimitive>
      {messages}
    </div>
  );
}

export type CardOptionProps = {
  value: string;
  /** A glyph or logo, shown in a tile at the start. */
  icon?: ReactNode;
  title: string;
  description?: string;
  disabled?: boolean;
  /** Why it cannot be chosen, shown in the card; only with `disabled`. */
  disabledReason?: string;
} & NativeAttributes;

/**
 * One card of a CardOptionGroup: a radio named by its title, or by a
 * caller's `aria-label` when one is given. `disabled` with
 * `disabledReason`, as a RadioGroup option: the reason is the card's last
 * line (a lock glyph) and describes it; it is `aria-disabled`, the arrow
 * keys and Tab skip it, and nothing chooses it.
 */
export function CardOption({
  value,
  icon,
  title,
  description,
  disabled,
  disabledReason,
  "aria-labelledby": ownLabelledBy,
  "aria-describedby": ownDescribedBy,
  ...native
}: CardOptionProps) {
  const base = useId();
  const titleId = `${base}title`;
  const descriptionId = description ? `${base}description` : undefined;
  const reason = disabled && disabledReason ? disabledReason : undefined;
  const reasonId = reason ? `${base}reason` : undefined;
  return (
    <RadioPrimitive.Root
      {...native}
      value={value}
      {...(reason ? HELD_RADIO : { disabled })}
      // A caller's aria-label names it in place of the title (a name
      // that says more than the title shows: "TV, 16:9").
      aria-labelledby={
        native["aria-label"] ? ownLabelledBy : joinIds(ownLabelledBy, titleId)
      }
      aria-describedby={joinIds(ownDescribedBy, descriptionId, reasonId)}
      render={<div />}
      data-slot="card-option"
      data-reason={reason ? "" : undefined}
      className={cn(
        SURFACE,
        "group flex cursor-pointer items-start gap-3.5 p-4 text-start select-none",
        "transition-[box-shadow,background-color,scale] duration-fast ease-standard",
        "hover:bg-subtle hover:ring-line-strong motion-safe:active:scale-[0.99]",
        "data-checked:bg-surface data-checked:ring-[1.5px] data-checked:ring-accent data-checked:hover:bg-surface data-checked:hover:ring-accent",
        "data-disabled:cursor-not-allowed data-disabled:opacity-45 data-disabled:hover:bg-surface data-disabled:hover:ring-line data-disabled:active:scale-100",
        // With a reason: on the quieter ground, legible (the reason is
        // text to read), no hover, no press.
        "data-reason:cursor-not-allowed data-reason:bg-subtle data-reason:hover:bg-subtle data-reason:hover:ring-line data-reason:active:scale-100",
        // Read-only: legible, on the quieter read-only ground, no hover.
        "data-readonly:cursor-default data-readonly:bg-subtle data-readonly:hover:bg-subtle data-readonly:hover:ring-line data-readonly:active:scale-100 data-readonly:data-checked:hover:ring-accent",
        "outline-none focus-visible:focus-ring",
      )}
    >
      {icon ? <IconTile>{icon}</IconTile> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          id={titleId}
          className={cn(
            "text-sm leading-5 font-semibold break-words hyphens-auto",
            reason ? "text-ink-muted" : "text-ink",
          )}
        >
          {title}
        </span>
        {description ? (
          <span
            id={descriptionId}
            className="text-[13px] leading-[18px] break-words hyphens-auto text-ink-muted"
          >
            {description}
          </span>
        ) : null}
        {reason ? (
          <ReasonLine id={reasonId!} slot="card-option-reason">
            {reason}
          </ReasonLine>
        ) : null}
      </span>
      {/* The radio circle, as RadioGroup draws it; the card is the radio. */}
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface shadow-[inset_0_0_0_1.5px_var(--ink-faint)]",
          "transition-[background-color,box-shadow] duration-fast ease-standard",
          "group-data-checked:bg-accent group-data-checked:shadow-none",
          // A group with an error rings the open circles, as RadioGroup.
          "[[data-slot=card-option-group][aria-invalid=true]_[data-slot=card-option]:not([data-checked])_&]:shadow-[inset_0_0_0_1.5px_var(--bad)]",
        )}
      >
        <span className="size-2 scale-0 rounded-full bg-on-accent transition-[scale] duration-fast ease-standard group-data-checked:scale-100" />
      </span>
    </RadioPrimitive.Root>
  );
}
