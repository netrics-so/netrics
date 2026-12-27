"use client";

import {
  cloneElement,
  useId,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";

import { oneCallerElement } from "#lib/caller-element";
import { cn } from "#lib/cn";
import { describedBy, withoutHandlers } from "#lib/disabled-reason";
import { DisabledReason } from "#lib/disabled-reason-tooltip";
import {
  phoneTargetAttribute,
  TAP_AREA,
  type PhoneTarget,
} from "#lib/phone-target";

import { mergeChildProps } from "./button";
import { Icon, type IconName } from "./icon";
import { Kbd } from "./kbd";

type ChildProps = Record<string, unknown> & {
  className?: string;
  children?: ReactNode;
};

export type IconButtonVariant = "surface" | "ghost";

const VARIANTS: Record<IconButtonVariant, string> = {
  surface:
    "bg-surface text-ink ring-1 ring-line ring-inset not-aria-disabled:hover:bg-background",
  ghost:
    "bg-transparent text-ink-muted not-aria-disabled:hover:bg-fill not-aria-disabled:hover:text-ink",
};

type IconButtonOwnProps = Omit<
  ComponentProps<"button">,
  "children" | "aria-label"
> & {
  icon: IconName;
  /** The accessible name, also shown as the tooltip. */
  label: string;
  variant?: IconButtonVariant;
  /**
   * Why it is disabled, with disabled: the button stays focusable
   * (aria-disabled, not the disabled attribute), a tap, click or key runs
   * nothing (nor submits, nor opens a menu it triggers) but shows the
   * label and the reason, which also describes it (lib/disabled-reason).
   */
  disabledReason?: string;
  /**
   * Its touch target below 720 px (lib/phone-target): "size" (default)
   * makes it 44 × 44; "area" keeps it 40 px and grows only its tap area
   * to 44 px (a dense row's button).
   */
  phoneTarget?: PhoneTarget;
  /**
   * Its keyboard shortcut as the system writes it ("⌘Z", "Ctrl+Z"), shown
   * after the label in its tooltip (a `Kbd`). The caller handles the key.
   */
  shortcut?: string | null;
  /**
   * What it does or what it adds to, in a few words ("2 slides · 1 min"):
   * the tooltip's second line under the label while it is enabled (a
   * reason takes its place while disabled), and its accessible
   * description (a hidden element its aria-describedby names), so the
   * words are never in the tooltip only.
   */
  description?: string;
  /**
   * Render the single child element (a next/link `Link`, an `<a>`) with
   * the button's look, name (`aria-label`), icon and tooltip instead of
   * a <button>; the child brings no content of its own. It keeps its own
   * semantics. Disabled, the child is not rendered: an inert span with
   * role="link" and aria-disabled takes its place (focusable with a
   * reason), so no child type can navigate.
   */
  asChild?: boolean;
};

/** Children only with `asChild` (the link element, without children of its own). */
export type IconButtonProps = IconButtonOwnProps &
  (
    | { asChild: true; children: ReactElement }
    | { asChild?: false; children?: never }
  );

/** The classes of an IconButton (for a stand-in with the same look). */
export function iconButtonClasses(
  variant: IconButtonVariant = "surface",
  className?: string,
  phoneTarget: PhoneTarget = "size",
): string {
  return cn(
    "grid size-10 shrink-0 cursor-pointer place-items-center rounded-full",
    TAP_AREA,
    phoneTarget === "size" && "max-phone:size-11",
    "transition-[background-color,color,scale] duration-fast ease-standard",
    "outline-none focus-visible:focus-ring motion-safe:not-aria-disabled:active:scale-[0.94]",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
    VARIANTS[variant],
    className,
  );
}

/** The tooltip: the label (and its shortcut), then a second line. */
function tooltip(
  label: string,
  shortcut: string | null | undefined,
  line: string | undefined,
): ReactElement | string {
  const head = shortcut ? (
    <>
      {label}
      <Kbd>{shortcut}</Kbd>
    </>
  ) : (
    label
  );
  if (!line) return head;
  return (
    <span className="flex flex-col">
      <span>{head}</span>
      <span className="font-normal">{line}</span>
    </span>
  );
}

/**
 * A round button with only an icon, named by its label: 40 px, 44 px
 * below 720 px (or its tap area only, with phoneTarget="area"). With
 * `asChild`, a link with the same look.
 */
export function IconButton({
  icon,
  label,
  variant = "surface",
  phoneTarget = "size",
  className,
  type = "button",
  disabled,
  disabledReason,
  shortcut,
  description,
  asChild = false,
  children,
  onClick,
  "aria-describedby": ownDescribedBy,
  ...props
}: IconButtonProps) {
  const reasonId = useId();
  const descriptionId = useId();
  const reason = disabled && disabledReason ? disabledReason : undefined;
  const classes = iconButtonClasses(variant, className, phoneTarget);
  // The second line: the reason while disabled with one, else what it does.
  const line = reason ?? description;
  const content = tooltip(label, reason ? undefined : shortcut, line);
  const describes = reason
    ? describedBy(ownDescribedBy, reasonId)
    : describedBy(ownDescribedBy, description ? descriptionId : undefined);
  const shared = {
    "aria-label": label,
    "data-slot": "icon-button",
    "data-variant": variant,
    "data-phone-target": phoneTargetAttribute(phoneTarget),
  };
  // The icon, and the description's hidden text inside the control
  // (read, never shown; only while no reason describes it instead), so
  // the control stays one element for the caller's layout.
  const glyph = (
    <>
      <Icon name={icon} size={18} />
      {description && !reason ? (
        <span id={descriptionId} hidden>
          {description}
        </span>
      ) : null}
    </>
  );

  if (
    !asChild &&
    children !== undefined &&
    process.env.NODE_ENV !== "production"
  )
    console.error(
      "IconButton: children are a link for `asChild` only; the icon is its content.",
    );

  if (asChild) {
    const element = oneCallerElement<ChildProps>(
      children,
      "IconButton asChild",
    );
    const linkClasses = cn(classes, element.props.className);
    if (disabled) {
      // A disabled link must not exist as a link (as Button's asChild):
      // the child is not rendered; a span that looks the same says it is
      // a disabled link, focusable while a reason explains it.
      const inert = withoutHandlers(props);
      for (const key of ["id", "title"])
        if (element.props[key] !== undefined) inert[key] = element.props[key];
      return (
        <DisabledReason reason={reason} reasonId={reasonId} content={content}>
          <span
            {...inert}
            {...shared}
            role="link"
            aria-disabled="true"
            tabIndex={reason ? 0 : undefined}
            aria-describedby={describes}
            className={linkClasses}
          >
            {glyph}
          </span>
        </DisabledReason>
      );
    }
    const merged = mergeChildProps(
      { ...props, ...shared, onClick },
      element.props,
    );
    // The name, look and description are the IconButton's, whatever the
    // child says; its own description comes first.
    merged["aria-label"] = label;
    merged.className = linkClasses;
    merged["aria-describedby"] = describedBy(
      element.props["aria-describedby"],
      describes,
    );
    return (
      <DisabledReason reason={undefined} reasonId={reasonId} content={content}>
        {cloneElement(element, merged, glyph)}
      </DisabledReason>
    );
  }

  // One element whether or not it is disabled, so a button that becomes
  // disabled (Undo while a save runs) keeps the focus.
  return (
    <DisabledReason reason={reason} reasonId={reasonId} content={content}>
      {reason ? (
        <button
          type={type}
          {...shared}
          className={classes}
          {...withoutHandlers(props)}
          aria-disabled={true}
          aria-describedby={describes}
        >
          {glyph}
        </button>
      ) : (
        <button
          type={type}
          {...shared}
          className={classes}
          {...props}
          disabled={disabled}
          aria-describedby={describes}
          onClick={onClick}
        >
          {glyph}
        </button>
      )}
    </DisabledReason>
  );
}
