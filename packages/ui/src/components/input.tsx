import type { ComponentProps } from "react";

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
};

/** The code variant's look on top of the field box (input-code.tsx). */
export const CODE_LOOK =
  "font-mono text-lg font-semibold tracking-[0.14em] uppercase placeholder:font-normal placeholder:tracking-[0.08em]";

export function Input({
  className,
  type = "text",
  variant = "default",
  ...props
}: InputProps) {
  if (variant === "code")
    return (
      <CodeInput
        type={type}
        className={cn(FIELD_BOX, "h-11 px-3.5", CODE_LOOK, className)}
        {...props}
      />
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
