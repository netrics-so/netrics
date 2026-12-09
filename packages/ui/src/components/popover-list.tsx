"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import {
  useId,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { MENU_ROW, POPOVER_ITEM } from "#lib/menu-row";

import { Icon, type IconName } from "./icon";
import { SpinnerMark } from "./spinner";

/*
 * Rows inside a Popover: the workspace switcher's workspaces and projects,
 * the account menu's links, the bell's sources. They look like a dropdown
 * menu's items (lib/menu-row), but a popover may also hold other content
 * (a theme control, an error), which a role="menu" may not. So the rows
 * are links and buttons, in labelled groups; the popover moves between
 * them with the arrow keys as well as with Tab (PopoverContent).
 *
 * The current choice of a set (the workspace you are in, the active
 * project) is marked with a check and aria-current. Labels wrap rather
 * than being cut, so a long name can be read in full on a touch screen.
 */

export type PopoverGroupProps = {
  /** A small uppercase heading that names the group. */
  title?: string;
  children: ReactNode;
  className?: string;
} & NativeAttributes;

export function PopoverGroup({
  title,
  children,
  className,
  ...native
}: PopoverGroupProps) {
  const id = useId();
  return (
    <div
      {...native}
      role="group"
      aria-labelledby={title ? id : native["aria-labelledby"]}
      data-slot="popover-group"
      className={cn("flex min-w-0 flex-col gap-px", className)}
    >
      {title ? (
        <p
          id={id}
          className="eyebrow mx-2.5 mt-1.5 mb-1 leading-4 break-words text-ink-muted"
        >
          {title}
        </p>
      ) : null}
      {children}
    </div>
  );
}

export type PopoverItemProps = {
  /** The row's label. */
  children: ReactNode;
  icon?: IconName;
  /** A leading mark in place of the icon (a workspace's initial). */
  leading?: ReactNode;
  /** After the label: a status chip, a count. */
  trailing?: ReactNode;
  /** The current choice of its group: a check, and aria-current. */
  current?: boolean;
  /** Its action is running: a spinner in place of the check. */
  pending?: boolean;
  /** danger: a destructive or leaving action (sign out). */
  tone?: "default" | "danger";
  /**
   * The element to render, such as a link (`<Link href=… />`); a
   * <button type="button"> by default.
   */
  render?: ReactElement<Record<string, unknown>>;
  onClick?: () => void;
  /**
   * Cannot be used. A button is disabled; a rendered element (a link)
   * gets aria-disabled, looks the same and ignores clicks.
   */
  disabled?: boolean;
  className?: string;
} & NativeAttributes;

export function PopoverItem({
  children,
  icon,
  leading,
  trailing,
  current = false,
  pending = false,
  tone = "default",
  render,
  onClick,
  disabled,
  className,
  ...native
}: PopoverItemProps) {
  // A link cannot be disabled: it says so and swallows the click.
  const inert = Boolean(render && disabled);
  const own = {
    ...native,
    "data-slot": POPOVER_ITEM,
    "data-tone": tone,
    "aria-current": current ? "true" : undefined,
    "aria-busy": pending || undefined,
    "aria-disabled": inert || undefined,
    onClick: inert ? (event: MouseEvent) => event.preventDefault() : onClick,
    className: cn(
      MENU_ROW,
      tone === "danger"
        ? "text-bad hover:bg-bad-tint focus-visible:bg-bad-tint"
        : "text-ink hover:bg-fill focus-visible:bg-fill",
      "focus-visible:focus-ring focus-visible:outline-offset-0",
      "disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
      className,
    ),
    children: (
      <>
        {leading ?? (icon ? <Icon name={icon} size={16} /> : null)}
        <span className="min-w-0 flex-1 break-words hyphens-auto">
          {children}
        </span>
        {trailing}
        {pending ? (
          <SpinnerMark className="size-3.5 text-ink-muted" />
        ) : current ? (
          <Icon name="check" size={16} className="text-ink" />
        ) : null}
      </>
    ),
  };
  return useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(
      render ? {} : { type: "button", disabled },
      own as Record<string, unknown>,
    ),
  });
}

export function PopoverSeparator({
  className,
  ...native
}: { className?: string } & NativeAttributes) {
  return (
    <div
      {...native}
      role="separator"
      data-slot="popover-separator"
      className={cn("mx-1 my-1 h-px shrink-0 bg-line-soft", className)}
    />
  );
}
