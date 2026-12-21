"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
} from "react";

import { cn } from "#lib/cn";

import { IconButton } from "./icon-button";
import { Input, type InputProps } from "./input";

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
 *   `revealLabel`, its state `aria-pressed`. A pointer press on it keeps
 *   the focus in the input (no blur, so the caret stays where it was).
 * - Shown, the input is `type="text"`; it is a password field again as
 *   soon as the focus leaves the field (input and toggle) and when its
 *   form is submitted or reset, so the browser sees a password field at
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
  const element = useRef<HTMLInputElement | null>(null);
  const setRef = useCallback(
    (node: HTMLInputElement | null) => {
      element.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  useEffect(() => {
    const form = element.current?.form;
    if (!form) return;
    const hide = () => setShown(false);
    form.addEventListener("submit", hide);
    form.addEventListener("reset", hide);
    return () => {
      form.removeEventListener("submit", hide);
      form.removeEventListener("reset", hide);
    };
  }, []);
  // The focus left the field (not to its own toggle): hidden again.
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next))
      setShown(false);
  };
  return (
    <div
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
      <span
        data-slot="password-reveal"
        className="absolute inset-y-0 end-0.5 flex items-center max-phone:end-0"
      >
        <IconButton
          variant="ghost"
          icon={shown ? "hide" : "show"}
          label={revealLabel}
          aria-pressed={shown}
          aria-controls={props.id}
          disabled={props.disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setShown((current) => !current)}
        />
      </span>
    </div>
  );
}
