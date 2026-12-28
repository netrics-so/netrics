"use client";

import {
  useEffect,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FocusEvent,
  type InputEvent,
  type Ref,
} from "react";

import { cn } from "#lib/cn";

import { Input, type InputProps } from "./input";
import { RevealToggle, useFormEvents, useOwnRef } from "./reveal-toggle";
import { Textarea, type TextareaProps } from "./textarea";

/*
 * A field for a secret that is not this site's password: an API token or
 * key, a third party's login that netrics stores, a private key (#1124).
 *
 * Password managers key on `type="password"`: they fill a saved site
 * password into it, offer to generate one, and offer to save what was
 * typed as this site's password once the form's request succeeds;
 * `autocomplete="off"` does not stop them on a password field. So the
 * field is a text input (or textarea) masked by
 * `-webkit-text-security: disc` (Chromium, WebKit, Firefox 114+), with
 * `autocomplete="off"`, no credential-like name, the markers 1Password,
 * LastPass, Bitwarden and Dashlane read to leave a field alone
 * (`data-1p-ignore`, `data-lpignore`, `data-bwignore`,
 * `data-form-type="other"`), and the opt-outs of spelling, autocorrection,
 * capitalisation and grammar extensions. No manager saves or fills it:
 * filling would put the site password into an API key field, the bug this
 * started from. Copying, cutting and dragging the masked value out are
 * blocked, as in a password field; pasting works. Callers never show a stored value back
 * (write-only): the field starts empty, and the page says that a value is
 * stored and offers to replace it.
 *
 * Where the browser has no mask: SecretInput falls back to
 * `type="password"` (never clear text, at the price of the password
 * manager acting there); SecretTextarea stays a textarea shown as typed
 * (no password form of a textarea exists), still out of form history,
 * spell check and grammar extensions, and without a show/hide toggle that
 * would do nothing.
 *
 * Show and hide: a toggle button at the field's end, named by
 * `revealLabel` ("Show API key"), its state `aria-pressed` (the name stays
 * the same). Shown, the value is plain text that may be copied. It is
 * hidden again when the focus leaves the field and its toggle, when the
 * field is emptied or its form resets. 44 × 44 px on phones, like every
 * IconButton.
 *
 * WebKit draws a masked textarea's line breaks as dots too: a pasted
 * private key shows as one line of dots there (Chromium and Firefox keep
 * its lines). The value keeps its lines; the toggle shows them.
 *
 * Accepted trade-off: the masked value is still the field's value for
 * assistive technology. A screen reader echoes each typed character and
 * reads the value when the field gets the focus, as for any text field (it
 * would say "secure text" for a password field). Only the person at the
 * screen hears their own input.
 */

/** Whether this browser masks text (`-webkit-text-security`). */
function maskSupported(): boolean {
  if (typeof CSS === "undefined" || typeof CSS.supports !== "function")
    return true;
  return CSS.supports("-webkit-text-security", "disc");
}

/** The attributes that keep browsers, managers and extensions out. */
const SECRET_ATTRIBUTES = {
  autoComplete: "off",
  autoCorrect: "off",
  autoCapitalize: "off",
  spellCheck: false,
  "data-1p-ignore": "true",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other",
  "data-gramm": "false",
  "data-gramm_editor": "false",
  "data-enable-grammarly": "false",
} as const;

const MASK = "[-webkit-text-security:disc]";

type SecretElement = HTMLInputElement | HTMLTextAreaElement;

type RevealProps = {
  /**
   * The show/hide toggle's accessible name, the same in both states
   * ("Show API key"); `aria-pressed` says whether the value is shown.
   */
  revealLabel: string;
};

export type SecretInputProps = Omit<InputProps, "type"> & RevealProps;
export type SecretTextareaProps = TextareaProps & RevealProps;

/**
 * The state both fields share: whether the browser masks, whether the
 * value is shown, the handlers that block copying and dragging while it
 * is masked and hide it again when the field is emptied or its form
 * resets, and the wrapper's, which hides it when the focus leaves the
 * field and its toggle.
 */
function useSecret<E extends SecretElement>(
  value: unknown,
  ref: Ref<E> | undefined,
  handlers: {
    onCopy?: ((event: ClipboardEvent<E>) => void) | undefined;
    onCut?: ((event: ClipboardEvent<E>) => void) | undefined;
    onDragStart?: ((event: DragEvent<E>) => void) | undefined;
    onInput?: ((event: InputEvent<E>) => void) | undefined;
  },
  /** Without the mask the value is in clear (a textarea): nothing to block. */
  clearWithoutMask: boolean,
) {
  // Masked on the server and at first render (nothing is typed before
  // hydration); a browser without the mask switches after it.
  const [maskable, setMaskable] = useState(true);
  useEffect(() => setMaskable(maskSupported()), []);
  const [shown, setShown] = useState(false);
  // A controlled field emptied by its owner (a save, a switch) hides again.
  if (shown && value === "") setShown(false);

  const [element, setRef] = useOwnRef<E>(ref);
  useFormEvents(element, ["reset"], () => setShown(false));

  const masked = !shown;
  const hidden = masked && (maskable || !clearWithoutMask);
  const block =
    <V extends ClipboardEvent<E> | DragEvent<E>>(own?: (event: V) => void) =>
    (event: V) => {
      if (hidden) event.preventDefault();
      own?.(event);
    };
  return {
    maskable,
    shown,
    masked,
    toggle: () => setShown((current) => !current),
    wrapperProps: {
      // The focus left the field and its toggle (to another field, the
      // page): the value is masked again, not left in sight.
      onBlur: (event: FocusEvent<HTMLDivElement>) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node && event.currentTarget.contains(next)))
          setShown(false);
      },
    },
    elementProps: {
      ...SECRET_ATTRIBUTES,
      ref: setRef,
      "data-masked": hidden || undefined,
      onCopy: block(handlers.onCopy),
      onCut: block(handlers.onCut),
      onDragStart: block(handlers.onDragStart),
      onInput: (event: InputEvent<E>) => {
        if (event.currentTarget.value === "") setShown(false);
        handlers.onInput?.(event);
      },
    },
  };
}

/**
 * A masked, write-only input for a secret (see above): the Input's look,
 * a show/hide toggle at its end. Native attributes, `id` and Field's
 * wiring reach the input.
 */
export function SecretInput({
  className,
  revealLabel,
  onCopy,
  onCut,
  onDragStart,
  onInput,
  ref,
  ...props
}: SecretInputProps) {
  const secret = useSecret<HTMLInputElement>(
    props.value,
    ref,
    {
      onCopy,
      onCut,
      onDragStart,
      onInput,
    },
    false,
  );
  const masking = secret.masked && secret.maskable;
  return (
    <div
      data-slot="secret-input"
      className="relative min-w-0"
      {...secret.wrapperProps}
    >
      <Input
        {...props}
        {...secret.elementProps}
        type={secret.masked && !secret.maskable ? "password" : "text"}
        className={cn("pe-12 max-phone:pe-13", masking && MASK, className)}
      />
      <RevealToggle
        slot="secret-reveal"
        label={revealLabel}
        shown={secret.shown}
        controls={props.id}
        disabled={props.disabled}
        onToggle={secret.toggle}
        className="absolute inset-y-0 end-0.5 flex items-center max-phone:end-0"
      />
    </div>
  );
}

/**
 * A masked, write-only textarea for a multi-line secret, such as a
 * private key in PEM (see above). Masked where the browser has the mask,
 * shown as typed where not. The toggle sits beside the box, at its top,
 * so it never covers a line or the box's scroll bar.
 */
export function SecretTextarea({
  className,
  revealLabel,
  onCopy,
  onCut,
  onDragStart,
  onInput,
  ref,
  ...props
}: SecretTextareaProps) {
  const secret = useSecret<HTMLTextAreaElement>(
    props.value,
    ref,
    { onCopy, onCut, onDragStart, onInput },
    true,
  );
  const masking = secret.masked && secret.maskable;
  return (
    <div
      data-slot="secret-textarea"
      className="flex min-w-0 items-start gap-2"
      {...secret.wrapperProps}
    >
      <Textarea
        {...props}
        {...secret.elementProps}
        className={cn("flex-1", masking && MASK, className)}
      />
      {secret.maskable ? (
        <RevealToggle
          slot="secret-reveal"
          label={revealLabel}
          shown={secret.shown}
          controls={props.id}
          disabled={props.disabled}
          onToggle={secret.toggle}
          className="flex shrink-0"
        />
      ) : null}
    </div>
  );
}
