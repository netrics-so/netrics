"use client";

import {
  useEffect,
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

/**
 * Hears the field's text on every change (typing, a paste, the picker,
 * the text tidied on leaving, a new `value` from the page) with the
 * colour it names, `#rrggbb`, or null while it names none ("#12",
 * "rgb(1, 2, 3)", empty): the form's way to know the field is invalid
 * (disable Save, count it as unsaved) before any colour is taken.
 */
export type ColorFieldTextChange = (text: string, value: string | null) => void;

/**
 * The text: kept by the field (leave `text` out; `onTextChange` still
 * reports it), or by the page (`text` with `onTextChange`), which can then
 * put the stored colour back after an unfinished edit (Reset, Discard),
 * also when that colour equals `value`. A new, different `value` replaces
 * the text either way.
 */
/** Where a colour came from: the text, or the picker. */
export type ColorFieldChange = "typed" | "picked";

type TextProps =
  | { text: string; onTextChange: ColorFieldTextChange }
  | { text?: undefined; onTextChange?: ColorFieldTextChange };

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
  /**
   * What is worth a look though the colour is usable ("3.4:1 on the
   * background: hard to read on a TV"): Field's warning line, in the
   * warning tone, describing both controls, without aria-invalid. An
   * error, and the text's own `invalidLabel`, win.
   */
  warning?: string;
  /** The colour, `#rrggbb` in lower case. */
  value: string;
  /**
   * Hears each whole valid colour taken, `#rrggbb` in lower case; `how`
   * says whether it came from the text or the picker (which reports every
   * colour it moves through while it is open).
   */
  onValueChange: (value: string, how: ColorFieldChange) => void;
  /** The picker was closed on a colour (the native `change`). */
  onPickCommitted?: () => void;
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
  /**
   * Submits the colour the text names (`#rrggbb`), never the typed text;
   * nothing while disabled; the form is refused while the text names none.
   */
  name?: string;
} & TextProps &
  NativeAttributes;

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
 *   is on its way to "#123456"), and the picker. The text is then
 *   written as `#rrggbb`.
 * - `onTextChange(text, colour | null)` hears every change of the text:
 *   the form knows at once that the field holds no colour.
 * - While the text is not a colour ("#12", "rgb(1, 2, 3)", empty) the
 *   swatch keeps the last valid colour and the text field is invalid,
 *   with `invalidLabel` as its message unless `error` is set.
 * - A new, different `value` from the page (a Reload, a save the server
 *   tidied; not a late echo of the colour this field reported last)
 *   replaces the text, also one the page keeps (it hears the new
 *   text through `onTextChange` and shows the value until it follows):
 *   value and text never disagree. Setting the same `value` again is no
 *   change React passes on, so a page that puts the stored colour back
 *   after an unfinished edit keeps the text (`text`) and sets both.
 * - In a native form the text field is invalid while its text names no
 *   colour (`setCustomValidity` with the field's message), so the form is
 *   refused; `name` submits the colour the text names, and nothing while
 *   disabled.
 * - The swatch's edge is --ink-faint (3:1 on the surfaces in both
 *   themes), so a colour close to the page still shows its box. Disabled,
 *   the colour stays as it is (it is data) and the text field fades.
 *
 * Native attributes reach the text field.
 */
export function ColorField({
  label,
  description,
  error,
  warning,
  value,
  onValueChange,
  onPickCommitted,
  pickerLabel,
  invalidLabel,
  disabled = false,
  readOnly = false,
  name,
  text: ownText,
  onTextChange,
  id: ownId,
  "aria-describedby": ownDescribedBy,
  ...native
}: ColorFieldProps) {
  const base = useId();
  const id = ownId ?? `${base}input`;
  const labelId = `${base}label`;
  const controlled = ownText !== undefined;
  const [kept, setKept] = useState(value);
  // A page that keeps the text but set only a new value: the value is
  // shown until the page's text follows (onTextChange tells it to).
  const [override, setOverride] = useState<string | null>(null);
  const [seenText, setSeenText] = useState(ownText);
  if (ownText !== seenText) {
    setSeenText(ownText);
    if (override !== null) setOverride(null);
  }
  const [shown, setShown] = useState(value);
  // A new colour from the page replaces the text, kept by the field or by
  // the page, unless the text names that colour already (it came from
  // here): the two never disagree. Reported below.
  const [followed, setFollowed] = useState(0);
  // The last colour this field reported: the page's echo of it (late,
  // after a transition or a debounce) is not a new colour from outside,
  // so it never overwrites what was typed since.
  const [reported, setReported] = useState<string | null>(null);
  if (value !== shown) {
    setShown(value);
    // The echo is expected once: whatever value comes next, the reported
    // colour is forgotten, so a later return to it (Undo, another theme
    // and back) replaces the text like any other new colour.
    const echo = reported !== null && value === reported;
    if (reported !== null) setReported(null);
    if (
      !echo &&
      parseHex(controlled ? (override ?? ownText) : kept) !== value
    ) {
      if (controlled) setOverride(value);
      else setKept(value);
      setFollowed((n) => n + 1);
    }
  }
  const text = controlled ? (override ?? ownText) : kept;
  const report = useRef(onTextChange);
  report.current = onTextChange;
  useEffect(() => {
    if (followed > 0) report.current?.(value, value);
    // Only when the page's value replaced the text (value is read then).
  }, [followed]);
  const pasted = useRef(false);
  // The picker's native `change` (it closed on a colour), which React's
  // onChange does not tell apart from a move.
  const picker = useRef<HTMLInputElement>(null);
  const committed = useRef(onPickCommitted);
  committed.current = onPickCommitted;
  useEffect(() => {
    const element = picker.current;
    if (!element) return;
    const done = () => committed.current?.();
    element.addEventListener("change", done);
    return () => element.removeEventListener("change", done);
  }, [readOnly]);

  const parsed = parseHex(text);
  const unfinished = parsed === null;
  const message =
    error ?? (unfinished && invalidLabel ? invalidLabel : undefined);
  // A native form refuses the field while its text names no colour, with
  // the field's own message (a lone space when it has none).
  const input = useRef<HTMLInputElement>(null);
  const validity = unfinished ? (message ?? " ") : "";
  useEffect(() => {
    input.current?.setCustomValidity(validity);
  }, [validity]);
  const { describedBy, messages } = useFieldMessages(
    {
      ...(description ? { description } : {}),
      ...(message ? { error: message } : {}),
      ...(warning ? { warning } : {}),
    },
    ownDescribedBy,
  );

  function write(next: string) {
    if (controlled) setOverride(null);
    else setKept(next);
    onTextChange?.(next, parseHex(next));
  }

  function emit(hex: string, how: ColorFieldChange) {
    setReported(hex);
    onValueChange(hex, how);
  }

  function take(hex: string, how: ColorFieldChange = "typed") {
    if (hex !== text) write(hex);
    if (hex !== value) emit(hex, how);
  }

  function edit(next: string, inputType: string | undefined) {
    const hex = parseHex(next);
    // The change says whether it was pasted; the paste event's mark only
    // where the change does not say (a paste that changed nothing fires
    // no change, so the mark alone would make the next keystroke one).
    const fromPaste =
      inputType === undefined
        ? pasted.current
        : inputType === "insertFromPaste";
    pasted.current = false;
    if (hex && fromPaste) take(hex);
    else {
      write(next);
      if (hex && isFullHex(next) && hex !== value) emit(hex, "typed");
    }
  }

  /** Leaving the field or Enter: a short form counts, the text is tidied. */
  function commit() {
    if (parsed && (parsed !== text || parsed !== value)) take(parsed);
  }

  const swatch = { "--color-field-swatch": value } as CSSProperties;
  return (
    <div
      data-slot="color-field"
      data-invalid={unfinished || Boolean(error) || undefined}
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
          )}
        >
          {readOnly ? null : (
            <input
              type="color"
              value={value}
              disabled={disabled}
              aria-label={pickerLabel}
              aria-describedby={describedBy}
              // The picker's own colour is always valid: only an error
              // about the colour (contrast) marks it.
              aria-invalid={error ? true : undefined}
              ref={picker}
              onChange={(event) => {
                const hex = parseHex(event.target.value);
                if (hex) take(hex, "picked");
              }}
              className="absolute inset-0 size-full cursor-pointer rounded-control opacity-0 outline-none disabled:cursor-not-allowed"
            />
          )}
        </span>
        <input
          type="text"
          {...native}
          ref={input}
          id={id}
          value={text}
          disabled={disabled}
          readOnly={readOnly}
          aria-describedby={describedBy}
          aria-invalid={unfinished || Boolean(error) || undefined}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          dir="ltr"
          maxLength={32}
          onPaste={() => {
            pasted.current = true;
          }}
          onChange={(event) =>
            edit(
              event.target.value,
              (event.nativeEvent as Partial<InputEvent>).inputType,
            )
          }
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
        {/* The colour the text names (the short form too); a disabled
            field submits nothing, and an unfinished one is refused. */}
        {name ? (
          <input
            type="hidden"
            name={name}
            value={parsed ?? value}
            disabled={disabled}
          />
        ) : null}
      </div>
      {messages}
    </div>
  );
}
