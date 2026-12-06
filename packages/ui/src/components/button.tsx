import { Button as ButtonPrimitive } from "@base-ui/react/button";
import {
  Children,
  cloneElement,
  isValidElement,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";

import { cn } from "#lib/cn";

import { Icon, type IconName } from "./icon";
import { SpinnerMark } from "./spinner";

type ChildProps = Record<string, unknown> & {
  className?: string;
  children?: ReactNode;
};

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
export type ButtonSize = "default" | "small";

/*
 * Pills (spec "Visual language"): 40 px high, 32 px small. Primary is ink
 * on light and light on dark, or the accent when the look asks for accent
 * buttons (<html data-accent-buttons>, the gallery's look switcher).
 * Hover darkens toward the surface with color-mix, so it works for every
 * token value; the press scale is motion and stays off under reduced
 * motion.
 */
const BASE =
  "inline-flex max-w-full min-w-0 cursor-pointer items-center justify-center gap-2 rounded-full font-[560] whitespace-nowrap select-none " +
  "transition-[background-color,color,box-shadow,scale] duration-fast ease-standard " +
  "outline-none focus-visible:focus-ring motion-safe:active:scale-[0.97] " +
  "disabled:pointer-events-none not-aria-busy:disabled:opacity-45 aria-disabled:pointer-events-none not-aria-busy:aria-disabled:opacity-45";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-ink text-on-ink hover:bg-[color-mix(in_srgb,var(--ink)_86%,var(--surface))] " +
    "in-data-accent-buttons:bg-accent in-data-accent-buttons:text-on-accent " +
    "in-data-accent-buttons:hover:bg-[color-mix(in_srgb,var(--accent)_86%,var(--surface))]",
  secondary:
    "bg-surface text-ink ring-1 ring-line ring-inset hover:bg-background",
  ghost: "bg-transparent text-ink hover:bg-fill",
  danger:
    "bg-bad text-on-ink hover:bg-[color-mix(in_srgb,var(--bad)_86%,var(--ink))]",
};

const SIZES: Record<ButtonSize, string> = {
  default: "h-10 px-4 text-sm",
  small: "h-8 px-3 text-[13px]",
};

export type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** An icon before the text. */
  icon?: IconName;
  /** Busy: disabled, with a spinner in place of the icon. */
  loading?: boolean;
  /**
   * Render the single child element (a link, say) with the button's look
   * instead of a <button>. It keeps its own semantics. Disabled or
   * loading, the child is replaced by an inert span with role="link" and
   * aria-disabled, so no child type (next/link included) can navigate.
   */
  asChild?: boolean;
};

export function buttonClassName({
  variant = "primary",
  size = "default",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn(BASE, VARIANTS[variant], SIZES[size], className);
}

export function Button({
  variant = "primary",
  size = "default",
  icon,
  loading = false,
  asChild = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const glyph = loading ? (
    <SpinnerMark />
  ) : icon ? (
    <Icon name={icon} size={size === "small" ? 14 : 16} />
  ) : null;
  const shared = {
    "data-slot": "button",
    "data-variant": variant,
    "data-size": size,
    "aria-busy": loading || undefined,
  };

  if (asChild) {
    const child = Children.only(children);
    if (!isValidElement<ChildProps>(child))
      throw new Error("Button asChild needs a single element child.");
    const element = child as ReactElement<ChildProps>;
    const classes = cn(
      buttonClassName({ variant, size, className }),
      element.props.className,
    );
    if (disabled || loading) {
      // A disabled link must not exist as a link: the child (an <a>, a
      // next/link Link, anything) is not rendered at all, so there is no
      // href to follow, no handler to run and nothing in the tab order,
      // whatever the child type would do on its own. In its place, a
      // span that looks the same and tells assistive technology it is a
      // disabled link. The Button's own non-handler attributes carry
      // over; of the child, its classes, text and name.
      const inert: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(props))
        if (!/^on[A-Z]/.test(key)) inert[key] = value;
      for (const key of ["aria-label", "title", "id"])
        if (element.props[key] !== undefined) inert[key] = element.props[key];
      return (
        <span
          {...inert}
          {...shared}
          role="link"
          aria-disabled="true"
          className={classes}
        >
          {glyph}
          {label(element.props.children)}
        </span>
      );
    }
    const merged = mergeChildProps({ ...props, ...shared }, element.props);
    merged.className = classes;
    return cloneElement(element, merged, glyph, label(element.props.children));
  }

  return (
    <ButtonPrimitive
      type="button"
      {...props}
      {...shared}
      disabled={disabled || loading}
      className={buttonClassName({ variant, size, className })}
    >
      {glyph}
      {label(children)}
    </ButtonPrimitive>
  );
}
