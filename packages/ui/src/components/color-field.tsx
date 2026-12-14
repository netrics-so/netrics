"use client";

import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";

import { cn } from "#lib/cn";
import { isFullHex, parseHex } from "#lib/hex-color";
import type { NativeAttributes } from "#lib/native";

import { FieldLabel } from "./field";
import { useFieldMessages } from "./field-message";
import { FIELD_BOX } from "./input";

export type ColorFieldProps = {
  /** The visible label; it names the text field and the group. */
  label: string;
  /** One line under the field saying what the colour is for. */
  description?: string;
  /**
   * What is wrong with the colour ("Text on surface is 2.9:1, too
   * low"); replaces the description, and `invalidLabel`, while set.
   */
  error?: string;
  /** The colour, `#rrggbb` in lower case. */
  value: string;
  /** Hears each whole valid colour, `#rrggbb` in lower case. */
  onValueChange: (value: string) => void;
  /** The swatch's name, "Pick {label}". */
  pickerLabel: string;
  /**
   * The message while the text is not a colour ("Enter a colour as
   * #rrggbb"). Without it the field is still marked invalid.
   */
  invalidLabel?: string;
  disabled?: boolean;
  /** Shown, selectable, not changeable: no picker, a still swatch. */
  readOnly?: boolean;
  /** Submits the text under this name. */
  name?: string;
} & NativeAttributes;

/**
 * A colour as a swatch and its hex code: the swatch (the native colour
 * picker, 44 × 44 px, so a tap target on phones too) joined to a hex text
 * field, with one label, one description or error, and one value.
 *
 * - The text field is the way in that always works (typing, pasting, a
 *   screen reader); the picker is a second way, named by `pickerLabel`
 *   and described by the same message. Both sit in a group named by the
 *   label.
 * - `onValueChange` hears only a whole valid colour: six digits as they
 *   are typed ("#123456", "AABBCC"), the short form ("#abc") when it is
 *   pasted, the field is left or Enter is pressed (while typing, "#123"
 *   is on its way to "#123456"). The text is then written as `#rrggbb`.
 * - While the text is not a colour ("#12", "rgb(1, 2, 3)", empty) the
 *   swatch keeps the last valid colour and the field is invalid, with
 *   `invalidLabel` as its message unless `error` is set.
 * - A new `value` from the page (a reset) replaces the text unless the
 *   text already names that colour.
 * - The swatch's edge is --ink-faint (3:1 on the surfaces in both
 *   themes), so a colour close to the page still shows its box.
 *
 * Native attributes reach the text field.
 */
export function ColorField({
  label,
  description,
  error,
  value,
  onValueChange,
  pickerLabel,
  invalidLabel,
  disabled = false,
  readOnly = false,
  name,
  id: ownId,
  "aria-describedby": ownDescribedBy,
  ...native
}: ColorFieldProps) {
  const base = useId();
  const id = ownId ?? `${base}input`;
  const labelId = `${base}label`;
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  // A new colour from the page replaces the text, unless the text is
  // that colour already (it came from here).
  if (value !== shown) {
    setShown(value);
    if (parseHex(text) !== value) setText(value);
  }
  const pasted = useRef(false);

  const parsed = parseHex(text);
  const unfinished = parsed === null;
  const message =
    error ?? (unfinished && invalidLabel ? invalidLabel : undefined);
  const { describedBy, messages } = useFieldMessages(
    {
      ...(description ? { description } : {}),
      ...(message ? { error: message } : {}),
    },
    ownDescribedBy,
  );
  const invalid = Boolean(error) || unfinished;

  function take(hex: string) {
    setText(hex);
    if (hex !== value) onValueChange(hex);
  }

  function edit(next: string) {
    const hex = parseHex(next);
    const fromPaste = pasted.current;
    pasted.current = false;
    if (hex && fromPaste) take(hex);
    else {
      setText(next);
      if (hex && isFullHex(next) && hex !== value) onValueChange(hex);
    }
  }

  /** Leaving the field or Enter: a short form counts, the text is tidied. */
  function commit() {
    if (parsed && parsed !== text) take(parsed);
  }

  const swatch = { "--color-field-swatch": value } as CSSProperties;
  return (
    <div
      data-slot="color-field"
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <FieldLabel label={label} htmlFor={id} id={labelId} disabled={disabled} />
      <div
        role="group"
        aria-labelledby={labelId}
        className="flex min-w-0 items-center gap-2"
      >
        <span
          data-slot="color-field-swatch"
          style={swatch}
          className={cn(
            "relative size-11 shrink-0 rounded-control bg-(--color-field-swatch)",
            // The edge, inside the colour: 3:1 against the page.
            "shadow-[inset_0_0_0_1px_var(--ink-faint)]",
            "has-focus-visible:focus-ring",
            disabled && "opacity-45",
          )}
        >
          {readOnly ? null : (
            <input
              type="color"
              value={value}
              disabled={disabled}
              aria-label={pickerLabel}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              onChange={(event) => {
                const hex = parseHex(event.target.value);
                if (hex) take(hex);
              }}
              className="absolute inset-0 size-full cursor-pointer rounded-control opacity-0 outline-none disabled:cursor-not-allowed"
            />
          )}
        </span>
        <input
          type="text"
          {...native}
          id={id}
          name={name}
          value={text}
          disabled={disabled}
          readOnly={readOnly}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          dir="ltr"
          maxLength={32}
          onPaste={() => {
            pasted.current = true;
          }}
          onChange={(event) => edit(event.target.value)}
          onBlur={() => {
            pasted.current = false;
            commit();
          }}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key === "Enter") commit();
          }}
          data-slot="color-field-input"
          className={cn(FIELD_BOX, "h-11 px-3.5 font-mono tabular-nums")}
        />
      </div>
      {messages}
    </div>
  );
}
