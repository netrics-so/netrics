"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

import { cn } from "#lib/cn";

import { Icon } from "./icon";
import type { InputProps } from "./input";
import { Tooltip } from "./tooltip";

/**
 * Hears the field's text on every change (typing, a step, a new `value`
 * from the page) with the number it names, or null while it names none
 * ("1,", "abc", a number outside `min`/`max`, more decimals than `step`
 * has): the form's way to know the field holds an unfinished text before
 * anything is taken. An empty text is null too; it is also the value
 * null (no number), which `onValueChange` hears.
 */
export type NumberFieldTextChange = (
  text: string,
  value: number | null,
) => void;

export type NumberFieldProps = Omit<
  InputProps,
  "type" | "value" | "defaultValue" | "onChange" | "min" | "max" | "step"
> & {
  /** The number, or null for none (the field is empty, the placeholder shows). */
  value: number | null;
  /** Hears each number taken (in range, finished), and null when emptied. */
  onValueChange: (value: number | null) => void;
  /** Hears every change of the text; see NumberFieldTextChange. */
  onTextChange?: NumberFieldTextChange;
  min?: number;
  max?: number;
  /**
   * What the arrows and the steppers add (default 1); PageUp and PageDown
   * add ten times it. Its decimals are the most a typed number may have:
   * a whole step takes whole numbers only.
   */
  step?: number;
  /** A short unit after the number inside the field ("s", "%"). */
  unit?: string;
  /** The stepper buttons' names ("Increase", "Decrease"). */
  labels: { increment: string; decrement: string };
};

/** How many decimals a number has as written ("0.25" → 2). */
function decimalsOf(step: number): number {
  const text = String(step);
  if (text.includes("e-")) return Number(text.split("e-")[1]);
  return text.includes(".") ? text.split(".")[1]!.length : 0;
}

const NUMBER = /^[+-]?\d+(?:[.,](\d+))?$/;

/**
 * The number a text names, null for none (unfinished, out of range, too
 * many decimals), or "empty" for an empty text.
 */
function parse(
  text: string,
  { min, max, decimals }: { min?: number; max?: number; decimals: number },
): number | null | "empty" {
  const trimmed = text.trim();
  if (trimmed === "") return "empty";
  const match = NUMBER.exec(trimmed);
  if (!match) return null;
  if ((match[1]?.length ?? 0) > decimals) return null;
  const number = Number(trimmed.replace(",", "."));
  if (!Number.isFinite(number)) return null;
  if (min !== undefined && number < min) return null;
  if (max !== undefined && number > max) return null;
  return number;
}

const format = (value: number | null) => (value === null ? "" : String(value));

/** The stepper buttons: a narrow column at the field's end. */
const STEPPER =
  "flex min-h-0 flex-1 cursor-pointer items-center justify-center rounded-small text-ink-muted outline-none " +
  "transition-[background-color,color] duration-fast ease-standard hover:bg-fill hover:text-ink " +
  "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent disabled:hover:text-ink-muted";

/**
 * A number typed or stepped: Input's 44 px box with an optional unit
 * inside it ("15 s") and two stepper buttons at its end.
 *
 * - A spin button (`role="spinbutton"`, `aria-valuenow`, `-min`, `-max`;
 *   with a unit, `aria-valuetext` says it: "15 s"). ArrowUp and ArrowDown
 *   add or take `step`, PageUp and PageDown ten steps, never past `min`
 *   or `max`; from an empty or unfinished text they start at the nearest
 *   limit (or 0).
 * - The steppers are named by `labels` and show it as a tooltip; they are
 *   not tab stops (the keys do the same), take no focus from the text,
 *   and are disabled at the limits.
 * - `onValueChange` hears only a finished number in range, as it is
 *   typed ("36" on the way to "360"), and null when the text is emptied.
 *   Anything else ("1,", "abc", 3601 above a max of 3600) stays in the
 *   field as typed, marked invalid, and is reported by `onTextChange`
 *   with null, never committed; leaving the field keeps it. A dot or a
 *   comma is the decimal mark.
 * - A new, different `value` from the page replaces the text (heard by
 *   `onTextChange`); a late echo of the number reported last does not.
 *
 * Field labels it like an Input: id, description and invalid state reach
 * the text field, and so do native attributes. `className` lays out the
 * box (its width), never its look.
 */
export function NumberField({
  value,
  onValueChange,
  onTextChange,
  min,
  max,
  step = 1,
  unit,
  labels,
  disabled,
  readOnly,
  className,
  onKeyDown,
  onBlur,
  "aria-invalid": ownInvalid,
  id,
  ...props
}: NumberFieldProps) {
  const ownId = useId();
  const inputId = id ?? ownId;
  const decimals = decimalsOf(step);
  const limits = { min, max, decimals };
  const [text, setText] = useState(() => format(value));
  // A new value from the page replaces the text unless the text names it
  // already or it is the echo of the number reported last (as ColorField).
  const [shown, setShown] = useState(value);
  const [reported, setReported] = useState<number | null | undefined>(
    undefined,
  );
  const [followed, setFollowed] = useState(0);
  if (value !== shown) {
    setShown(value);
    const named = parse(text, limits);
    if (value !== reported && (named === "empty" ? null : named) !== value) {
      setText(format(value));
      setFollowed((n) => n + 1);
    }
  }
  const report = useRef(onTextChange);
  report.current = onTextChange;
  useEffect(() => {
    if (followed > 0) report.current?.(format(value), value);
    // Only when the page's value replaced the text (value is read then).
  }, [followed]);

  const parsed = parse(text, limits);
  const unfinished = parsed === null;
  const current = parsed === "empty" ? null : parsed;
  const input = useRef<HTMLInputElement>(null);

  function take(next: number | null) {
    if (next !== value) {
      setReported(next);
      onValueChange(next);
    }
  }

  function edit(next: string) {
    setText(next);
    const named = parse(next, limits);
    const number = named === "empty" ? null : named;
    onTextChange?.(next, number);
    if (named !== null) take(number);
  }

  /** Steps by `by` from the number shown, or from a limit when none. */
  function stepBy(by: number) {
    if (disabled || readOnly) return;
    const typed = Number(text.trim().replace(",", "."));
    let next: number;
    if (current !== null) next = current + by;
    else if (text.trim() !== "" && Number.isFinite(typed))
      // Out of range or too precise: from the limit it passed.
      next =
        max !== undefined && typed > max
          ? max
          : min !== undefined && typed < min
            ? min
            : typed + by;
    else next = by > 0 ? (min ?? 0) : (max ?? min ?? 0);
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    next = Number(next.toFixed(decimals));
    const nextText = format(next);
    setText(nextText);
    onTextChange?.(nextText, next);
    take(next);
  }

  const atMax = max !== undefined && current !== null && current >= max;
  const atMin = min !== undefined && current !== null && current <= min;
  // The steppers never take the focus from the text (nor move it there).
  const keepFocus = (event: PointerEvent<HTMLButtonElement>) =>
    event.preventDefault();

  return (
    <div
      data-slot="number-field"
      data-invalid={unfinished || undefined}
      data-disabled={disabled || undefined}
      className={cn(
        "flex h-11 w-full min-w-0 items-center rounded-control bg-surface text-ink",
        "shadow-[inset_0_0_0_1px_var(--line)] transition-[box-shadow,background-color] duration-fast ease-standard",
        "hover:shadow-[inset_0_0_0_1px_var(--line-strong)]",
        "has-[input:focus-visible]:field-focus has-[input[aria-invalid=true]]:field-invalid",
        // Read-only: Input's quieter ground, no hover; disabled: faded.
        "has-[input:read-only:enabled]:bg-subtle has-[input:read-only:enabled]:hover:shadow-[inset_0_0_0_1px_var(--line)]",
        "has-[input:disabled]:cursor-not-allowed has-[input:disabled]:bg-subtle has-[input:disabled]:opacity-45",
        className,
      )}
    >
      <input
        {...props}
        ref={input}
        id={inputId}
        type="text"
        role="spinbutton"
        inputMode={
          min !== undefined && min >= 0
            ? decimals > 0
              ? "decimal"
              : "numeric"
            : "text"
        }
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={text}
        disabled={disabled}
        readOnly={readOnly}
        aria-valuenow={current ?? undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={
          unit && text.trim() !== "" ? `${text} ${unit}` : undefined
        }
        aria-invalid={
          unfinished ||
          ownInvalid === true ||
          ownInvalid === "true" ||
          undefined
        }
        onChange={(event) => edit(event.target.value)}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          onKeyDown?.(event);
          if (event.defaultPrevented || event.altKey || event.metaKey) return;
          const by =
            event.key === "ArrowUp"
              ? step
              : event.key === "ArrowDown"
                ? -step
                : event.key === "PageUp"
                  ? 10 * step
                  : event.key === "PageDown"
                    ? -10 * step
                    : 0;
          if (by === 0) return;
          event.preventDefault();
          stepBy(by);
        }}
        onBlur={(event) => {
          onBlur?.(event);
          // A finished number is written tidily ("05" → "5", "1,5" → "1.5");
          // an unfinished text stays as typed.
          if (current !== null && format(current) !== text) {
            setText(format(current));
            onTextChange?.(format(current), current);
          }
        }}
        data-slot="number-field-input"
        className={cn(
          "h-full w-0 min-w-0 flex-1 bg-transparent pl-3.5 text-base text-ink tabular-nums outline-none phone:text-sm",
          "placeholder:text-ink-muted disabled:cursor-not-allowed",
          unit ? "pr-1" : "pr-2",
        )}
      />
      {unit ? (
        <span
          aria-hidden="true"
          data-slot="number-field-unit"
          className="shrink-0 pr-2 text-base text-ink-muted select-none phone:text-sm"
        >
          {unit}
        </span>
      ) : null}
      {readOnly ? (
        <span className="w-2 shrink-0" />
      ) : (
        <div
          data-slot="number-field-steppers"
          className="flex h-full w-8 shrink-0 flex-col gap-px py-1 pr-1"
        >
          <Tooltip content={labels.increment} side="top">
            <button
              type="button"
              tabIndex={-1}
              aria-label={labels.increment}
              aria-controls={inputId}
              disabled={disabled || atMax}
              onPointerDown={keepFocus}
              onClick={() => stepBy(step)}
              className={STEPPER}
            >
              <Icon name="chevron-down" size={14} className="rotate-180" />
            </button>
          </Tooltip>
          <Tooltip content={labels.decrement} side="bottom">
            <button
              type="button"
              tabIndex={-1}
              aria-label={labels.decrement}
              aria-controls={inputId}
              disabled={disabled || atMin}
              onPointerDown={keepFocus}
              onClick={() => stepBy(-step)}
              className={STEPPER}
            >
              <Icon name="chevron-down" size={14} />
            </button>
          </Tooltip>
        </div>
      )}
    </div>
  );
}
