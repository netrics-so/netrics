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
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full font-[560] whitespace-nowrap select-none " +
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
   * instead of a <button>. It keeps its own semantics.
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
    if (!isValidElement<{ className?: string; children?: ReactNode }>(child))
      throw new Error("Button asChild needs a single element child.");
    const element = child as ReactElement<
      Record<string, unknown> & { className?: string; children?: ReactNode }
    >;
    return cloneElement(
      element,
      {
        ...props,
        ...shared,
        ...element.props,
        "aria-disabled": disabled || loading || undefined,
        className: cn(
          buttonClassName({ variant, size, className }),
          element.props.className,
        ),
      },
      glyph,
      element.props.children,
    );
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
      {children}
    </ButtonPrimitive>
  );
}
