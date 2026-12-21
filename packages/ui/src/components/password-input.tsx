"use client";

import { useLayoutEffect, useRef, useState, type FocusEvent } from "react";

import { cn } from "#lib/cn";

import { Input, type InputProps } from "./input";
import { RevealToggle, useFormEvents, useOwnRef } from "./reveal-toggle";

export type PasswordInputProps = Omit<InputProps, "type" | "autoComplete"> & {
  /**
   * What the browser and password managers may do with it: fill a saved
   * password (`current-password`), offer and save a new one
   * (`new-password`), or neither (`off`, a setup token). Required: a
   * password field without it is the classic way to break autofill.
   */
  autoComplete: "current-password" | "new-password" | "off";
  /**
   * The show/hide toggle's accessible name, the same in both states
   * ("Show password"); `aria-pressed` says whether the text is shown.
   */
  revealLabel: string;
};

/**
 * A person's own password (spec "New and extended components"): a real
 * `<input type="password">`, so password managers fill it and offer to
 * save what was typed, with a toggle at its end that shows the text, so
 * a new password can be checked once instead of typed twice. Not
 * `SecretInput`, which keeps managers away (an API key is not this site's
 * password).
 *
 * - The toggle is an IconButton inside the field's end, after the input in
 *   the tab order, `type="button"` (it never submits), named by
 *   `revealLabel`, its state `aria-pressed`. A pointer press on it does
 *   not move the focus out of the input (the caret stays where it was).
 * - Shown, the input is `type="text"`, and the focus is always in the
 *   field: a press of the toggle while the focus is elsewhere (the field
 *   filled by a password manager, the focus still in the email field)
 *   moves it into the input, caret at the end. So the text is shown only
 *   while the field has the focus: it is a password field again as soon
 *   as the focus leaves the field (input and toggle), and when its form
 *   is submitted or reset, so the browser sees a password field at
 *   submission and a shown password is never left on the screen.
 * - Spelling, autocorrection and capitalisation stay off in both states:
 *   a shown password is never sent to a spelling service.
 * - The value goes nowhere but the input's own `value`: no data
 *   attribute, no title, no storage.
 *
 * Native attributes, `id` and Field's wiring reach the input.
 */
export function PasswordInput({
  className,
  revealLabel,
  autoComplete,
  ref,
  ...props
}: PasswordInputProps) {
  const [shown, setShown] = useState(false);
  const [element, setRef] = useOwnRef<HTMLInputElement>(ref);
  const field = useRef<HTMLDivElement | null>(null);
  useFormEvents(element, ["submit", "reset"], () => setShown(false));
  // Shown by a press while the focus was outside the field: the focus
  // goes into the input once it is a text field, the caret at the end.
  const focusInput = useRef(false);
  useLayoutEffect(() => {
    if (!focusInput.current) return;
    focusInput.current = false;
    const input = element.current;
    if (!input) return;
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [shown, element]);
  const toggle = () => {
    const inside =
      field.current?.contains(document.activeElement ?? null) ?? false;
    if (!shown && !inside) focusInput.current = true;
    setShown((current) => !current);
  };
  // The focus left the field (not to its own toggle): hidden again.
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next))
      setShown(false);
  };
  return (
    <div
      ref={field}
      data-slot="password-input"
      className="relative min-w-0"
      onBlur={onBlur}
    >
      <Input
        {...props}
        ref={setRef}
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        className={cn("pe-12 max-phone:pe-13", className)}
      />
      <RevealToggle
        slot="password-reveal"
        label={revealLabel}
        shown={shown}
        controls={props.id}
        disabled={props.disabled}
        keepFocus
        onToggle={toggle}
        className="absolute inset-y-0 end-0.5 flex items-center max-phone:end-0"
      />
    </div>
  );
}
