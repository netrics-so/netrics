"use client";

import { useEffect, useState, type ClipboardEvent } from "react";

import { Input, type InputProps } from "@netrics/ui/components/input";

/** Whether this browser masks a text field (`-webkit-text-security`). */
function maskSupported(): boolean {
  if (typeof CSS === "undefined" || typeof CSS.supports !== "function")
    return true;
  return CSS.supports("-webkit-text-security", "disc");
}

/**
 * An input for a secret that is not this site's password: an API token,
 * an API key, a third party's login that netrics stores (plan Task 16).
 *
 * Browsers' password managers key on `type="password"`: they fill a saved
 * site password into it, offer to generate one ("Suggest strong
 * password" for `autocomplete="new-password"`), and offer to save what
 * was typed as this site's password once the form goes after a
 * successful request; `autocomplete="off"` does not stop them on a
 * password field. So this is a text input masked by
 * `-webkit-text-security: disc` (Chrome, Safari, Firefox 114+), with
 * `autocomplete="off"`, no credential-like name, the markers 1Password,
 * LastPass, Bitwarden and Dashlane read to leave a field alone, and the
 * opt-outs of spelling, autocorrection and grammar extensions. Copying
 * and cutting the value are blocked, as in a password field; pasting
 * works. The callers never show a stored value back (write-only).
 *
 * Where the mask is not supported, it falls back to `type="password"`:
 * never clear text, at the price of the password manager acting there.
 *
 * Accepted trade-off: a screen reader echoes each typed character and
 * reads the whole value when the field gets the focus, as for any text
 * field (it would say "secure text" for a password field). Only the
 * person at the screen hears their own input.
 */
export function SecretInput({
  className,
  onCopy,
  onCut,
  ...props
}: Omit<InputProps, "type">) {
  // Text on the server and at first render (nothing is typed before
  // hydration); a browser without the mask switches to a password field.
  const [masked, setMasked] = useState(true);
  useEffect(() => setMasked(maskSupported()), []);
  const block = (
    event: ClipboardEvent<HTMLInputElement>,
    own?: (event: ClipboardEvent<HTMLInputElement>) => void,
  ) => {
    event.preventDefault();
    own?.(event);
  };
  return (
    <Input
      {...props}
      type={masked ? "text" : "password"}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      data-1p-ignore="true"
      data-lpignore="true"
      data-bwignore="true"
      data-form-type="other"
      data-gramm="false"
      data-gramm_editor="false"
      data-enable-grammarly="false"
      onCopy={(event) => block(event, onCopy)}
      onCut={(event) => block(event, onCut)}
      className={[masked ? "[-webkit-text-security:disc]" : "", className]
        .filter(Boolean)
        .join(" ")}
    />
  );
}
