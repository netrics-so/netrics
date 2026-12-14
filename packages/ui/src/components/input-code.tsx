"use client";

import type { ChangeEvent, ComponentProps } from "react";

/*
 * Input's `code` variant (input.tsx): the one part that needs the client,
 * so the plain Input stays a server component. What is typed or pasted
 * is put in upper case before the caller's onChange hears it, with the
 * caret where it was; text being composed (an input method) is left
 * alone until it is committed. Internal: package.json does not export it.
 */
export function CodeInput({ onChange, ...props }: ComponentProps<"input">) {
  function upper(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const composing = (event.nativeEvent as InputEvent).isComposing;
    const next = input.value.toUpperCase();
    if (!composing && next !== input.value) {
      const { selectionStart, selectionEnd, selectionDirection } = input;
      input.value = next;
      if (selectionStart !== null && selectionEnd !== null)
        input.setSelectionRange(
          selectionStart,
          selectionEnd,
          selectionDirection ?? undefined,
        );
    }
    onChange?.(event);
  }
  return (
    <input
      autoComplete="one-time-code"
      autoCapitalize="characters"
      autoCorrect="off"
      spellCheck={false}
      dir="ltr"
      {...props}
      data-slot="input"
      data-variant="code"
      onChange={upper}
    />
  );
}
