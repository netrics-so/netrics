import { useId, type ComponentProps, type ReactNode } from "react";

import { cn } from "#lib/cn";

import { CodeInput } from "./input-code";

/*
 * Registry item (shadcn base-nova "input"), rewritten to the mockup's
 * field: 44 px, 12 px radius, a hairline border drawn as an inset shadow
 * that darkens on hover, turns accent with a soft halo on focus and --bad
 * when invalid (styles.css field-focus, field-invalid). A plain <input>,
 * not Base UI's Input: that one only adds wiring to Base UI's own Field,
 * which we do not use, and the plain element stays a server component.
 *
 * 16 px text on phones keeps iOS from zooming into the page on focus;
 * 14 px from the phone breakpoint up, like the rest of the interface.
 */
export const FIELD_BOX =
  "w-full min-w-0 rounded-control bg-surface text-base text-ink phone:text-sm " +
  "shadow-[inset_0_0_0_1px_var(--line)] outline-none " +
  "transition-[box-shadow,background-color] duration-fast ease-standard " +
  "placeholder:text-ink-muted hover:shadow-[inset_0_0_0_1px_var(--line-strong)] " +
  "focus-visible:field-focus aria-invalid:field-invalid " +
  // Filled in by the browser: still the field's own surface and ink, not
  // the browser's (light) autofill colour in the dark theme.
  "autofill:field-autofill " +
  // Read-only: still focusable and selectable, on a quieter ground, no
  // hover; it is :read-only and enabled (disabled fields match :read-only).
  // Inputs and textareas only: a <button> (the Select trigger) always
  // matches :read-only; the Select uses data-readonly instead.
  "[&:is(input,textarea)]:read-only:enabled:bg-subtle [&:is(input,textarea)]:read-only:enabled:hover:shadow-[inset_0_0_0_1px_var(--line)] " +
  // Disabled: faded like every disabled control, and inert.
  "disabled:cursor-not-allowed disabled:bg-subtle disabled:opacity-45";

export type InputProps = ComponentProps<"input"> & {
  /**
   * `code`: a code to copy from a screen (a pairing code): monospace,
   * wide tracking, upper case shown and typed, no spelling marks,
   * `autoCapitalize="characters"`, `autoComplete="one-time-code"`, left to
   * right also in a right-to-left page. The caller still normalises the
   * value (spaces, dashes) where it reads it.
   */
  variant?: "default" | "code";
  /**
   * A unit after the value ("EUR", "%", "s"), inside the field, in the
   * muted ink: the input and the unit share one box (its hover, focus,
   * invalid, read-only and disabled looks), and the unit describes the
   * input after its Field's lines, so the value is heard with it. Not
   * with `variant="code"`. `className` then reaches the box.
   */
  suffix?: ReactNode;
};

/**
 * The box of an Input with a suffix: the field's look (FIELD_BOX) on the
 * wrapper, its states read from the input inside.
 */
const SUFFIX_BOX =
  "flex w-full min-w-0 items-center rounded-control bg-surface " +
  "shadow-[inset_0_0_0_1px_var(--line)] " +
  "transition-[box-shadow,background-color] duration-fast ease-standard " +
  "hover:shadow-[inset_0_0_0_1px_var(--line-strong)] " +
  "has-[input:focus-visible]:field-focus has-[input[aria-invalid=true]]:field-invalid " +
  "has-[input[aria-invalid=true]:focus-visible]:shadow-(--field-ring-invalid-focus) " +
  "has-[input:read-only:enabled]:bg-subtle has-[input:read-only:enabled]:hover:shadow-[inset_0_0_0_1px_var(--line)] " +
  "has-[input:disabled]:cursor-not-allowed has-[input:disabled]:bg-subtle has-[input:disabled]:opacity-45";

/** The code variant's look on top of the field box (input-code.tsx). */
export const CODE_LOOK =
  "font-mono text-lg font-semibold tracking-[0.14em] uppercase placeholder:font-normal placeholder:tracking-[0.08em]";

export function Input({
  className,
  type = "text",
  variant = "default",
  suffix,
  ...props
}: InputProps) {
  const suffixId = `${useId()}suffix`;
  if (variant === "code")
    return (
      <CodeInput
        type={type}
        className={cn(FIELD_BOX, "h-11 px-3.5", CODE_LOOK, className)}
        {...props}
      />
    );
  if (suffix !== undefined && suffix !== null && suffix !== false)
    return (
      <span data-slot="input-box" className={cn(SUFFIX_BOX, className)}>
        {/* No width of its own (w-0, it takes the rest): an input's
            default width would make the box wider than a 320 px column
            in WebKit. */}
        <input
          type={type}
          data-slot="input"
          {...props}
          aria-describedby={
            [props["aria-describedby"], suffixId].filter(Boolean).join(" ") ||
            undefined
          }
          className="h-11 w-0 min-w-0 flex-1 bg-transparent ps-3.5 pe-2 text-base text-ink outline-none placeholder:text-ink-muted disabled:cursor-not-allowed phone:text-sm"
        />
        <span
          id={suffixId}
          data-slot="input-suffix"
          className="shrink-0 pe-3.5 text-base whitespace-nowrap text-ink-muted tabular-nums select-none phone:text-sm"
        >
          {suffix}
        </span>
      </span>
    );
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(FIELD_BOX, "h-11 px-3.5", className)}
      {...props}
    />
  );
}
