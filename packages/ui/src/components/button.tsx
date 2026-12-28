import { Button as ButtonPrimitive } from "@base-ui/react/button";
import {
  cloneElement,
  useId,
  type ComponentProps,
  type ReactNode,
} from "react";

import { oneCallerElement } from "#lib/caller-element";
import { BusyLive } from "#lib/busy-live";
import { cn } from "#lib/cn";
import { describedBy, withoutHandlers } from "#lib/disabled-reason";
import { DisabledReason } from "#lib/disabled-reason-tooltip";
import {
  phoneTargetAttribute,
  TAP_AREA,
  type PhoneTarget,
} from "#lib/phone-target";

import { Icon, type IconName } from "./icon";
import { Kbd } from "./kbd";
import { SpinnerMark } from "./spinner";

type ChildProps = Record<string, unknown> & {
  className?: string;
  children?: ReactNode;
};

/**
 * A button's own attributes and the focus order: not for the inert span
 * of a disabled or loading `asChild` (it takes the focus only to read a
 * reason).
 */
const BUTTON_ONLY = [
  "type",
  "form",
  "formAction",
  "formEncType",
  "formMethod",
  "formNoValidate",
  "formTarget",
  "name",
  "value",
  "tabIndex",
  "autoFocus",
  "popoverTarget",
  "popoverTargetAction",
  "command",
  "commandfor",
];

/**
 * The child's props over the button's, as a slot does: the child wins,
 * except that event handlers both define run both (the child's first) and
 * undefined never overwrites a value.
 */
export function mergeChildProps(
  outer: Record<string, unknown>,
  inner: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...outer };
  for (const [key, value] of Object.entries(inner)) {
    if (value === undefined) continue;
    const before = merged[key];
    merged[key] =
      /^on[A-Z]/.test(key) &&
      typeof value === "function" &&
      typeof before === "function"
        ? (...args: unknown[]) => {
            (value as (...a: unknown[]) => unknown)(...args);
            (before as (...a: unknown[]) => unknown)(...args);
          }
        : value;
  }
  return merged;
}

/**
 * The text of a pill: one line, cut with an ellipsis when the pill meets
 * its container (the full text stays in the DOM for assistive technology).
 */
function label(children: ReactNode) {
  return children === undefined || children === null ? null : (
    <span className="min-w-0 truncate">{children}</span>
  );
}

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
/**
 * default: 40 px. small: 32 px, for a dense place. form: a one-form
 * page's primary button (the entry pages): the form's whole width, 40 px
 * from 720 px and 48 px below it, a thumb's target under the fields'
 * 44 px.
 */
export type ButtonSize = "default" | "small" | "form";
/** A ghost button's colour: its ink, or the danger colour. */
export type ButtonTone = "default" | "danger";

/*
 * Pills (spec "Visual language"): 40 px high, 32 px small; below 720 px
 * at least 44 px, a finger's target (#1185), unless phoneTarget="area"
 * keeps the visible size and grows only the tap area (lib/phone-target).
 * Primary is ink on light and light on dark (the brand has no accent
 * colour: --accent equals ink).
 * Hover darkens toward the surface with color-mix, so it works for every
 * token value; the press scale is motion and stays off under reduced
 * motion. Disabled (the attribute) it takes no pointer events; disabled
 * with a reason (aria-disabled) it keeps them, for the reason's tooltip,
 * but neither hovers nor presses. Busy (aria-disabled with aria-busy) it
 * keeps its colours (no fade: it is working, not unavailable), takes no
 * press and shows the progress cursor.
 */
const BASE =
  "inline-flex max-w-full min-w-0 cursor-pointer items-center justify-center gap-2 rounded-full font-[560] whitespace-nowrap select-none " +
  "transition-[background-color,color,box-shadow,scale] duration-fast ease-standard " +
  "outline-none focus-visible:focus-ring motion-safe:not-aria-disabled:active:scale-[0.97] " +
  "disabled:pointer-events-none not-aria-busy:disabled:opacity-45 not-aria-busy:aria-disabled:cursor-not-allowed aria-busy:cursor-progress not-aria-busy:aria-disabled:opacity-45";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-ink text-on-ink not-aria-disabled:hover:bg-[color-mix(in_srgb,var(--ink)_86%,var(--surface))]",
  secondary:
    "bg-surface text-ink ring-1 ring-line ring-inset not-aria-disabled:hover:bg-background",
  ghost: "bg-transparent text-ink not-aria-disabled:hover:bg-fill",
  // Not a variant of its own: the ghost with the danger tone (below).
  danger:
    "bg-bad text-on-ink not-aria-disabled:hover:bg-[color-mix(in_srgb,var(--bad)_86%,var(--ink))]",
};

/** A ghost button in the danger tone (DropdownMenuItem's danger row's colours). */
const GHOST_DANGER =
  "bg-transparent text-bad not-aria-disabled:hover:bg-bad-tint";

/** The phone target's classes. */
const PHONE: Record<PhoneTarget, string> = {
  size: cn(TAP_AREA, "max-phone:min-h-11 max-phone:min-w-11"),
  area: TAP_AREA,
};

const SIZES: Record<ButtonSize, string> = {
  default: "h-10 px-4 text-sm",
  small: "h-8 px-3 text-[13px]",
  form: "h-10 w-full px-4 text-sm max-phone:h-12",
};

export type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  /**
   * With `variant="ghost"`: "danger" draws it in the danger colour with a
   * danger-tinted hover, for a destructive action that is not the main
   * one ("Delete widget" beside "Done"). Other variants ignore it.
   */
  tone?: ButtonTone;
  size?: ButtonSize;
  /** An icon before the text. */
  icon?: IconName;
  /**
   * Busy (a save in flight): a spinner in place of the icon; it keeps the
   * focus and stays in the tab order (aria-disabled and aria-busy, never
   * the disabled attribute), and a click, Enter or Space runs nothing and
   * submits nothing until it is done.
   */
  loading?: boolean;
  /**
   * What it is busy with ("Saving…"), said once each time it becomes busy
   * (a polite live region outside the button; its name stays its text).
   * Without it the busy state is only aria-busy.
   */
  loadingLabel?: string;
  /**
   * Render the single child element (a link, say) with the button's look
   * instead of a <button>. It keeps its own semantics. Disabled or
   * loading, the child is replaced by an inert span with role="link" and
   * aria-disabled, so no child type (next/link included) can navigate.
   */
  asChild?: boolean;
  /**
   * Why it is disabled, with disabled: the control stays focusable
   * (aria-disabled instead of the disabled attribute), activating it runs
   * nothing (nor submits) but shows the reason, which is also a tooltip on
   * hover and keyboard focus and the control's description
   * (lib/disabled-reason). Without disabled, ignored.
   */
  disabledReason?: string;
  /**
   * Its touch target below 720 px (lib/phone-target): "size" (default)
   * makes it at least 44 px high, the small size too; "area" keeps its
   * height and grows only its tap area to 44 px.
   */
  phoneTarget?: PhoneTarget;
  /**
   * Its keyboard shortcut as the system writes it ("⌘S", "Ctrl+S"), shown
   * with its words in a tooltip while it is enabled (a `Kbd`). The caller
   * handles the key.
   */
  shortcut?: string | null;
  /**
   * What it does, in a few words ("Arrange 9:16 by hand"): a tooltip on
   * hover and keyboard focus while it is enabled, and its accessible
   * description (a hidden element its aria-describedby names), so it
   * reaches everyone. Not with `asChild` (an error in development).
   */
  description?: string;
};

export function buttonClassName({
  variant = "primary",
  tone = "default",
  size = "default",
  phoneTarget = "size",
  className,
}: {
  variant?: ButtonVariant;
  tone?: ButtonTone;
  size?: ButtonSize;
  phoneTarget?: PhoneTarget;
  className?: string;
} = {}): string {
  return cn(
    BASE,
    variant === "ghost" && tone === "danger" ? GHOST_DANGER : VARIANTS[variant],
    SIZES[size],
    PHONE[phoneTarget],
    className,
  );
}

export function Button({
  variant = "primary",
  tone = "default",
  size = "default",
  phoneTarget = "size",
  icon,
  loading = false,
  loadingLabel,
  asChild = false,
  disabled,
  disabledReason,
  shortcut,
  description,
  className,
  children,
  ...props
}: ButtonProps) {
  const reasonId = useId();
  const descriptionId = useId();
  // Disabled with a reason (not while loading: that is a wait, not a rule).
  const reason =
    disabled && !loading && disabledReason ? disabledReason : undefined;
  const glyph = loading ? (
    <SpinnerMark />
  ) : icon ? (
    <Icon name={icon} size={size === "small" ? 14 : 16} />
  ) : null;
  // The busy period's announcement, beside the control (portalled).
  const withLive = (node: ReactNode) =>
    loadingLabel ? (
      <>
        {node}
        <BusyLive busy={loading} label={loadingLabel} />
      </>
    ) : (
      node
    );
  const shared = {
    "data-slot": "button",
    "data-variant": variant,
    "data-tone": variant === "ghost" && tone === "danger" ? tone : undefined,
    "data-size": size,
    "data-phone-target": phoneTargetAttribute(phoneTarget),
    "aria-busy": loading || undefined,
  };

  if (asChild) {
    // A link styled as a button has no tooltip of its own: its words
    // belong in the link's text or the page.
    if (description && process.env.NODE_ENV !== "production")
      console.error(
        "Button: `description` does nothing with `asChild`; put the words in the link or beside it.",
      );
    const element = oneCallerElement<ChildProps>(children, "Button asChild");
    const classes = cn(
      buttonClassName({ variant, tone, size, phoneTarget, className }),
      element.props.className,
    );
    if (disabled || loading) {
      // A disabled link must not exist as a link: the child (an <a>, a
      // next/link Link, anything) is not rendered at all, so there is no
      // href to follow, no handler to run and nothing in the tab order,
      // whatever the child type would do on its own. In its place, a
      // span that looks the same and tells assistive technology it is a
      // disabled link. The Button's own attributes carry over but its
      // handlers and what only a button or a focusable element reads
      // (type, form, name, value, tabIndex, …); of the child, its
      // classes, text, name, data attributes and ref. A link's target
      // and rel mean nothing on a span that opens nothing.
      const inert = withoutHandlers(props);
      for (const key of BUTTON_ONLY) delete inert[key];
      for (const [key, value] of Object.entries(element.props))
        if (
          value !== undefined &&
          (key.startsWith("data-") ||
            ["aria-label", "title", "id", "ref"].includes(key))
        )
          inert[key] = value;
      const span = (
        <span
          {...inert}
          {...shared}
          role="link"
          aria-disabled="true"
          // With a reason, it can be focused to read it.
          tabIndex={reason ? 0 : undefined}
          aria-describedby={describedBy(
            inert["aria-describedby"],
            reason ? reasonId : undefined,
          )}
          className={classes}
        >
          {glyph}
          {label(element.props.children)}
        </span>
      );
      return withLive(
        reason ? (
          <DisabledReason reason={reason} reasonId={reasonId}>
            {span}
          </DisabledReason>
        ) : (
          span
        ),
      );
    }
    const merged = mergeChildProps({ ...props, ...shared }, element.props);
    merged.className = classes;
    return withLive(
      cloneElement(element, merged, glyph, label(element.props.children)),
    );
  }

  // One element whether it is enabled, busy or disabled with a reason, so
  // a button that becomes busy (Save while saving) or disabled with a
  // reason keeps the focus. Busy, Base UI keeps it focusable
  // (focusableWhenDisabled: aria-disabled, no disabled attribute) and
  // refuses the press, its keys and the submit. Disabled with a reason,
  // DisabledReason refuses them and shows the reason. The description's
  // hidden text follows it (read, never shown).
  const classes = buttonClassName({
    variant,
    tone,
    size,
    phoneTarget,
    className,
  });
  const control = (
    <DisabledReason
      reason={reason}
      reasonId={reasonId}
      content={
        reason ? undefined : description ? (
          <>
            {description}
            {shortcut ? <Kbd>{shortcut}</Kbd> : null}
          </>
        ) : shortcut ? (
          <>
            {label(children)}
            <Kbd>{shortcut}</Kbd>
          </>
        ) : undefined
      }
    >
      <ButtonPrimitive
        type="button"
        {...(reason ? withoutHandlers(props) : props)}
        {...shared}
        {...(reason
          ? {
              // Not Base UI's disabled: it would swallow the press that
              // shows the reason. aria-disabled, and DisabledReason
              // neutralises it.
              "aria-disabled": "true" as const,
              "aria-describedby": describedBy(
                props["aria-describedby"],
                reasonId,
              ),
            }
          : {
              "aria-describedby": describedBy(
                props["aria-describedby"],
                description ? descriptionId : undefined,
              ),
              disabled: disabled || loading,
              focusableWhenDisabled: loading,
            })}
        className={classes}
      >
        {glyph}
        {label(children)}
      </ButtonPrimitive>
    </DisabledReason>
  );
  if (!description) return withLive(control);
  return withLive(
    <>
      {control}
      <span id={descriptionId} hidden>
        {description}
      </span>
    </>,
  );
}
