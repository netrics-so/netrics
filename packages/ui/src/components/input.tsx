import type { ComponentProps } from "react";

import { cn } from "#lib/cn";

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

export type InputProps = ComponentProps<"input">;

export function Input({ className, type = "text", ...props }: InputProps) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(FIELD_BOX, "h-11 px-3.5", className)}
      {...props}
    />
  );
}
