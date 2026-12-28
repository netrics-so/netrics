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
import { IconButton } from "./icon-button";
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

/** How a number came: typed into the text, or a step. */
export type NumberFieldChange = "typed" | "stepped";

/**
 * The text: kept by the field (leave `text` out; `onTextChange` still
 * reports it), or by the page (`text` with `onTextChange`), so an
 * unfinished text survives a remount (a tab switch, a reselection, a
 * breakpoint change) and the page can put the stored number back after
 * an unfinished edit, also when it equals `value`. ColorField's contract.
 */
type TextProps =
  | { text: string; onTextChange: NumberFieldTextChange }
  | { text?: undefined; onTextChange?: NumberFieldTextChange };

export type NumberFieldProps = Omit<
  InputProps,
  "type" | "value" | "defaultValue" | "onChange" | "min" | "max" | "step"
> &
  TextProps & {
    /** The number, or null for none (the field is empty, the placeholder shows). */
    value: number | null;
    /**
     * Hears each number taken (in range, finished), and null when emptied;
     * `how` says whether it was typed or stepped (the arrows, Home, End,
     * Page Up and Down, the steppers).
     */
    onValueChange: (value: number | null, how: NumberFieldChange) => void;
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

/** The number as text, with the decimal mark the person used ("," or "."). */
const format = (value: number | null, mark: "," | "." = ".") =>
  value === null
    ? ""
    : mark === ","
      ? String(value).replace(".", ",")
      : String(value);

/** The decimal mark a text uses: a comma when it has one. */
const markOf = (text: string): "," | "." => (text.includes(",") ? "," : ".");

/** The stepper buttons: a narrow column at the field's end (desktop). */
const STEPPER =
  "flex min-h-0 flex-1 cursor-pointer items-center justify-center rounded-small text-ink-muted outline-none " +
  "transition-[background-color,color] duration-fast ease-standard hover:bg-fill hover:text-ink " +
  "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent disabled:hover:text-ink-muted";

/**
 * A number typed or stepped: Input's 44 px box with an optional unit
 * inside it ("15 s") and steppers.
 *
 * - A spin button (`role="spinbutton"`, `aria-valuenow`, `-min`, `-max`;
 *   with a unit, `aria-valuetext` says it: "15 s"). ArrowUp and ArrowDown
 *   add or take `step`, PageUp and PageDown ten steps, Home and End go to
 *   `min` and `max`; never past them. A number off the step's grid steps
 *   to the grid first (12 with step 5 goes up to 15). From an empty or
 *   unfinished text the keys start at the nearest limit (or 0).
 * - Steppers named by `labels` (and their tooltips), disabled at the
 *   limits, not tab stops (the keys do the same), taking no focus from
 *   the text: a compact column of two chevrons at the box's end for a
 *   fine pointer; on a touch screen (coarse pointer) and below 720 px,
 *   minus and plus IconButtons, 44 px targets: beside the box while the
 *   field is at least 184 px wide, under it (at its end) when narrower.
 * - `onValueChange` hears only a finished number in range, as it is
 *   typed ("36" on the way to "360"), and null when the text is emptied.
 *   Anything else ("1,", "abc", 3601 above a max of 3600) stays in the
 *   field as typed, marked invalid (and refused by a native form), and
 *   is reported by `onTextChange` with null, never committed; leaving
 *   the field keeps it. A dot or a comma is the decimal mark; the one
 *   the person typed is kept.
 * - `text` with `onTextChange` keeps the text in the page (ColorField's
 *   contract): an unfinished text survives a remount.
 * - A new, different `value` from the page replaces the text (heard by
 *   `onTextChange`); the page's echo of the number reported last does
 *   not, once. A later return to that number is a new value.
 *
 * Field labels it like an Input: id, description and invalid state reach
 * the text field, and so do native attributes. `className` lays out the
 * field (its width), never its look.
 */
export function NumberField({
  value,
  onValueChange,
  onTextChange,
  text: ownText,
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
  const named = (text: string) => {
    const parsed = parse(text, limits);
    return parsed === "empty" ? null : parsed;
  };
  const controlled = ownText !== undefined;
  const [kept, setKept] = useState(() => format(value));
  // A page that keeps the text but set only a new value: the value is
  // shown until the page's text follows (onTextChange tells it to).
  const [override, setOverride] = useState<string | null>(null);
  const [seenText, setSeenText] = useState(ownText);
  if (ownText !== seenText) {
    setSeenText(ownText);
    if (override !== null) setOverride(null);
  }
  const text = controlled ? (override ?? ownText) : kept;
  // A new value from the page replaces the text unless the text names it
  // already or it is the page's echo of the number reported last. The
  // echo is expected once: whatever value comes next, it is forgotten,
  // so a later return to that number (a reselection, Undo then Redo)
  // replaces the text like any other.
  const [shown, setShown] = useState(value);
  const [reported, setReported] = useState<number | null | undefined>(
    undefined,
  );
  const [followed, setFollowed] = useState(0);
  if (value !== shown) {
    setShown(value);
    const echo = reported !== undefined && value === reported;
    if (reported !== undefined) setReported(undefined);
    if (!echo && named(text) !== value) {
      const next = format(value, markOf(text));
      if (controlled) setOverride(next);
      else setKept(next);
      setFollowed((n) => n + 1);
    }
  }
  const report = useRef(onTextChange);
  report.current = onTextChange;
  const shownText = useRef(text);
  shownText.current = text;
  useEffect(() => {
    if (followed > 0) report.current?.(shownText.current, value);
    // Only when the page's value replaced the text (value is read then).
  }, [followed]);

  const parsed = parse(text, limits);
  const unfinished = parsed === null;
  const current = parsed === "empty" ? null : parsed;
  const input = useRef<HTMLInputElement>(null);
  // A native form refuses the field while its text names no number.
  useEffect(() => {
    input.current?.setCustomValidity(unfinished ? " " : "");
  }, [unfinished]);

  function take(next: number | null, how: NumberFieldChange) {
    if (next !== value) {
      setReported(next);
      onValueChange(next, how);
    }
  }

  function write(next: string) {
    if (controlled) setOverride(null);
    else setKept(next);
    onTextChange?.(next, named(next));
  }

  function edit(next: string) {
    write(next);
    if (parse(next, limits) !== null) take(named(next), "typed");
  }

  function set(next: number) {
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    next = Number(next.toFixed(decimals));
    write(format(next, markOf(text)));
    take(next, "stepped");
  }

  /** Steps by `by` from the number shown, or from a limit when none. */
  function stepBy(by: number) {
    if (disabled || readOnly) return;
    const typed = Number(text.trim().replace(",", "."));
    if (current !== null) {
      // Off the step's grid: to the grid first, in the step's direction.
      const base = min ?? 0;
      const units = Number(((current - base) / step).toFixed(9));
      if (Number.isInteger(units)) set(current + by);
      else
        set(
          by > 0
            ? base + Math.ceil(units) * step + (by - step)
            : base + Math.floor(units) * step + (by + step),
        );
    } else if (text.trim() !== "" && Number.isFinite(typed))
      // Out of range or too precise: from the limit it passed.
      set(
        max !== undefined && typed > max
          ? max
          : min !== undefined && typed < min
            ? min
            : typed + by,
      );
    else set(by > 0 ? (min ?? 0) : (max ?? min ?? 0));
  }

  const atMax = max !== undefined && current !== null && current >= max;
  const atMin = min !== undefined && current !== null && current <= min;
  // The steppers never take the focus from the text (nor move it there).
  const keepFocus = (event: PointerEvent<HTMLButtonElement>) =>
    event.preventDefault();
  const touchStepper = (direction: "decrement" | "increment") => (
    <IconButton
      icon={direction === "increment" ? "plus" : "minus"}
      label={labels[direction]}
      variant="surface"
      tabIndex={-1}
      aria-controls={inputId}
      disabled={disabled || (direction === "increment" ? atMax : atMin)}
      onPointerDown={keepFocus}
      onClick={() => stepBy(direction === "increment" ? step : -step)}
      data-slot={`number-field-${direction}`}
      className="pointer-coarse:size-11"
    />
  );

  return (
    <div
      data-slot="number-field"
      data-invalid={unfinished || undefined}
      data-disabled={disabled || undefined}
      // The touch steppers sit beside the box while the field is at least
      // 184 px wide (the box's 80 px basis, room for four digits and a
      // unit, the 8 px gap and two 44 px buttons with 8 px between);
      // narrower (a pair of fields at 304 or 352 px), they wrap under the
      // box, at its end, still 44 px. Decided by the field's own width.
      className={cn(
        "flex w-full min-w-0 flex-wrap items-center gap-2",
        className,
      )}
    >
      <div
        data-slot="number-field-box"
        className={cn(
          "flex h-11 min-w-0 flex-1 basis-20 items-center rounded-control bg-surface text-ink",
          "shadow-[inset_0_0_0_1px_var(--line)] transition-[box-shadow,background-color] duration-fast ease-standard",
          "hover:shadow-[inset_0_0_0_1px_var(--line-strong)]",
          "has-[input:focus-visible]:field-focus has-[input[aria-invalid=true]]:field-invalid",
          // Read-only: Input's quieter ground, no hover; disabled: faded.
          "has-[input:read-only:enabled]:bg-subtle has-[input:read-only:enabled]:hover:shadow-[inset_0_0_0_1px_var(--line)]",
          "has-[input:disabled]:cursor-not-allowed has-[input:disabled]:bg-subtle has-[input:disabled]:opacity-45",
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
            unit && current !== null ? `${text.trim()} ${unit}` : undefined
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
            if (
              (event.key === "Home" && min !== undefined) ||
              (event.key === "End" && max !== undefined)
            ) {
              event.preventDefault();
              if (!disabled && !readOnly)
                set(event.key === "Home" ? min! : max!);
              return;
            }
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
            // A finished number is written tidily ("05" → "5", " 1,50" →
            // "1,5", the person's decimal mark kept); an unfinished text
            // stays as typed.
            const tidy = format(current, markOf(text));
            if (current !== null && tidy !== text) write(tidy);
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
            className="flex h-full w-8 shrink-0 flex-col gap-px py-1 pr-1 max-phone:hidden pointer-coarse:hidden"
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
      {readOnly ? null : (
        <div
          data-slot="number-field-touch-steppers"
          className="ms-auto hidden shrink-0 items-center gap-2 max-phone:flex pointer-coarse:flex"
        >
          {touchStepper("decrement")}
          {touchStepper("increment")}
        </div>
      )}
    </div>
  );
}
