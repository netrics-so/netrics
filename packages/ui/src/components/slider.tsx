"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { useLayoutEffect, useRef } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { FIELD_LABEL } from "./field-message";

export type SliderProps = NativeAttributes & {
  /** The visible label; it names the slider. */
  label: string;
  value: number;
  /** Hears each value as the thumb moves (drag, track press, keys). */
  onValueChange: (value: number) => void;
  /**
   * Hears the value once a change is done: a drag let go, a track press,
   * a key. An editor with undo records one step here, not per move.
   */
  onValueCommitted?: (value: number) => void;
  min: number;
  max: number;
  /** The arrows' step (default 1); PageUp and PageDown move ten steps. */
  step?: number;
  /**
   * The value in words ("40 %"): shown at the end of the label row and
   * the slider's aria-valuetext. Without it, the number.
   */
  valueText?: (value: number) => string;
  disabled?: boolean;
};

/**
 * A value on a scale, dragged or stepped (Base UI Slider): the label
 * with the value in words at its end, then the track. One thumb, named by
 * the label; its range input carries `aria-valuetext` and the native
 * attributes (an `id` names the thumb's box: Base UI keeps the input's own,
 * which its label points at). The arrows move by `step`, PageUp and PageDown by ten steps
 * (Shift with an arrow too), Home and End to the limits.
 *
 * The track runs across the whole width; the thumb (20 px) sits in a
 * 44 px tall row below the phone breakpoint and a 32 px row from it, so
 * a finger and a pointer both have room around it. The value shown at the
 * row's end is hidden from assistive technology: the slider says it.
 */
export function Slider({
  label,
  value,
  onValueChange,
  onValueCommitted,
  min,
  max,
  step = 1,
  valueText,
  disabled = false,
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  ...native
}: SliderProps) {
  const text = valueText ? valueText(value) : String(value);
  // Base UI hands only a thumb's aria-label, -labelledby and -describedby
  // to its range input; the other native attributes (test ids, the rest
  // of aria-*) are put on the input here, so they reach the control.
  const input = useRef<HTMLInputElement>(null);
  const attributes = Object.entries(native).filter(
    ([, given]) => given !== undefined && given !== false,
  );
  const key = JSON.stringify(attributes);
  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
    for (const [name, given] of attributes)
      element.setAttribute(name, String(given));
    return () => {
      for (const [name] of attributes) element.removeAttribute(name);
    };
    // Keyed on the attributes' content, not the object's identity.
  }, [key]);
  return (
    <SliderPrimitive.Root
      value={value}
      onValueChange={(next) =>
        onValueChange(Array.isArray(next) ? next[0]! : (next as number))
      }
      onValueCommitted={
        onValueCommitted
          ? (next) =>
              onValueCommitted(
                Array.isArray(next) ? next[0]! : (next as number),
              )
          : undefined
      }
      min={min}
      max={max}
      step={step}
      largeStep={10 * step}
      disabled={disabled}
      thumbAlignment="edge"
      data-slot="slider"
      className="flex min-w-0 flex-col gap-1.5"
    >
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <SliderPrimitive.Label
          data-slot="slider-label"
          // Disabled: the label turns muted (still 4.5:1), the track fades.
          className={cn(FIELD_LABEL, "min-w-0 data-disabled:text-ink-muted")}
        >
          {label}
        </SliderPrimitive.Label>
        <span
          aria-hidden="true"
          data-slot="slider-value"
          className="shrink-0 text-[13px] leading-5 text-ink-muted tabular-nums"
        >
          {text}
        </span>
      </div>
      <SliderPrimitive.Control
        data-slot="slider-control"
        className="flex h-11 w-full touch-none items-center select-none phone:h-8 data-disabled:cursor-not-allowed data-disabled:opacity-45"
      >
        <SliderPrimitive.Track className="relative h-1.5 w-full rounded-full bg-fill">
          <SliderPrimitive.Indicator className="rounded-full bg-ink" />
          <SliderPrimitive.Thumb
            id={id}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            aria-describedby={ariaDescribedBy}
            inputRef={input}
            getAriaValueText={valueText ? (_, v) => valueText(v) : null}
            data-slot="slider-thumb"
            className={cn(
              "size-5 cursor-grab rounded-full bg-surface shadow-raised ring-1 ring-line-strong",
              "transition-[scale,box-shadow] duration-fast ease-standard data-dragging:cursor-grabbing motion-safe:data-dragging:scale-110",
              "has-focus-visible:focus-ring data-disabled:cursor-not-allowed",
            )}
          />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}
