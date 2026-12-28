"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import { Fragment, useEffect, useId, useRef, useState } from "react";

import { cn } from "#lib/cn";
import { groupRuns } from "#lib/group-runs";
import type { ChoiceValueProps } from "#lib/choice";
import type { NativeAttributes } from "#lib/native";
import { useLayer } from "#lib/layer-stack";

import { Icon } from "./icon";
import { FIELD_BOX } from "./input";

/*
 * Registry item (shadcn base-nova "select", Base UI), folded into one
 * component and restyled: the trigger is the Input's 44 px box with a
 * chevron, the popup a floating card under it with 12 px rows. Base UI
 * gives the keyboard (Enter, Space and the arrows open; arrows move;
 * typing jumps to a matching option; Escape closes and returns focus) and
 * the listbox roles.
 *
 * A click on its label (a Field's <label for>) focuses the trigger and
 * leaves the popup shut, as a native <select>: the browser's label
 * activation would click the trigger and open it.
 *
 * The popup lives in a portal, so a flyout or any overflow box cannot
 * clip it. It opens below the trigger (above when there is no room), as
 * wide as the trigger and never wider than the viewport; long option
 * labels wrap; many options scroll inside it.
 */

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  /**
   * The heading of the options it belongs to ("Built-in", "Custom"):
   * consecutive options with one group are listed under its label.
   */
  group?: string;
};

export type SelectProps = ChoiceValueProps &
  NativeAttributes & {
    options: SelectOption[];
    /** Shown while nothing is chosen. */
    placeholder?: string;
    disabled?: boolean;
    /**
     * Shows the value fully legible but cannot be changed: no chevron, and
     * the popup does not open. Still focusable, marked aria-readonly, the
     * value read with the name.
     */
    readOnly?: boolean;
    /** For form submission (a hidden input carries the value). */
    name?: string;
    /**
     * The form cannot be sent without a value: native validation on the
     * hidden input (a form that checks itself sets noValidate) and
     * aria-required on the trigger. As Combobox.
     */
    required?: boolean;
    /** Set by Field: the trigger's id, description and invalid state. */
    id?: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean | "true" | "false";
    /** A name when no Field labels it. */
    "aria-label"?: string;
    /**
     * Reading the options failed: the trigger shows an error mark and is
     * described by `label`; the popup says `label` in place of the
     * options and, with `retryLabel` and `onRetry`, offers a retry button
     * (focused as it opens); without them (a retry cannot mend it) there
     * is none. The same shape as Combobox's.
     */
    loadError?:
      | { label: string; retryLabel: string; onRetry: () => void }
      | { label: string; retryLabel?: undefined; onRetry?: undefined };
    className?: string;
  };

export function Select({
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  disabled,
  readOnly,
  name,
  required,
  id,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  loadError,
  className,
  ...native
}: SelectProps) {
  // In the layer stack while open: a press outside that closes the popup
  // does not also close the flyout or modal it sits in (lib/layer-stack).
  const [open, setOpen] = useState(false);
  const ignores = useLayer(open);
  const errorId = useId();
  // A type-ahead key pressed on the trigger, until the end of its task:
  // the choice it may make is the person's.
  const typing = useRef(false);
  // A click on a <label> of the trigger only focuses it: the label's
  // activation (a click on the trigger) is cancelled.
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = trigger.current;
    if (!element) return;
    const labels = [...(element.labels ?? [])];
    const focusOnly = (event: MouseEvent) => {
      // A click on the trigger inside a label that wraps it is its own.
      if (element.contains(event.target as Node)) return;
      event.preventDefault();
      element.focus();
    };
    for (const label of labels) label.addEventListener("click", focusOnly);
    return () => {
      for (const label of labels) label.removeEventListener("click", focusOnly);
    };
  }, [id]);
  const item = (option: SelectOption) => (
    <SelectPrimitive.Item
      key={option.value}
      value={option.value}
      disabled={option.disabled}
      data-slot="select-item"
      className="flex min-h-10 cursor-pointer items-center gap-2 rounded-control px-3 py-2 text-base outline-none select-none max-phone:min-h-11 phone:text-sm data-highlighted:bg-fill data-selected:font-[560] data-disabled:cursor-not-allowed data-disabled:opacity-45"
    >
      <SelectPrimitive.ItemText className="min-w-0 flex-1 break-words hyphens-auto">
        {option.label}
      </SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="flex shrink-0">
        <Icon name="check" size={16} />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
  return (
    <SelectPrimitive.Root
      // Base UI lets a read-only select open and be browsed; here it
      // stays shut, as a read-only field has nothing to choose.
      open={open && !readOnly}
      onOpenChange={(next, details) => {
        if (next && readOnly) return;
        if (!next && ignores(details)) return;
        setOpen(next);
      }}
      items={options}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next, details) => {
        if (next === null) return;
        // Base UI sets a value of its own when the chosen option leaves
        // the list (SelectPositioner's onMapChange: the value the Select
        // was mounted with, reason "none", no event). A controlled Select
        // belongs to its caller, who just chose or set another value:
        // that reset is dropped. Type-ahead on the closed trigger (also
        // "none", no event) comes from a key on the trigger; autofill
        // carries its own change event; both still count.
        if (
          value !== undefined &&
          details.reason === "none" &&
          details.event.type === "base-ui" &&
          !typing.current
        )
          return;
        typing.current = false;
        onValueChange?.(next);
      }}
      disabled={disabled}
      readOnly={readOnly}
      name={name}
      required={required}
    >
      <SelectPrimitive.Trigger
        {...native}
        ref={trigger}
        id={id}
        aria-describedby={
          [describedBy, loadError ? `${errorId}trigger` : undefined]
            .filter(Boolean)
            .join(" ") || undefined
        }
        aria-invalid={invalid === true || invalid === "true" || undefined}
        // A failed read opens a small dialog, not a listbox.
        {...(loadError ? { "aria-haspopup": "dialog" as const } : {})}
        data-slot="select-trigger"
        onKeyDownCapture={(event) => {
          // Only what type-ahead reads: one printable character without a
          // modifier (a shortcut such as Ctrl+Z on the trigger is not a
          // choice of this Select).
          if (
            event.key.length !== 1 ||
            event.metaKey ||
            event.ctrlKey ||
            event.altKey
          )
            return;
          typing.current = true;
          setTimeout(() => {
            typing.current = false;
          });
        }}
        className={cn(
          FIELD_BOX,
          "flex h-11 cursor-pointer items-center justify-between gap-2 pr-3 pl-3.5 text-left",
          "data-popup-open:field-focus data-disabled:cursor-not-allowed data-disabled:bg-subtle data-disabled:opacity-45",
          // Read-only: the Input's read-only look, no chevron, no hover.
          "data-readonly:cursor-default data-readonly:bg-subtle data-readonly:hover:shadow-[inset_0_0_0_1px_var(--line)]",
          className,
        )}
      >
        <SelectPrimitive.Value
          data-slot="select-value"
          placeholder={placeholder}
          className="min-w-0 flex-1 truncate data-placeholder:text-ink-muted"
        />
        {loadError ? (
          <span
            data-slot="select-load-error-mark"
            className="flex shrink-0 text-bad"
          >
            <Icon name="error" size={16} />
          </span>
        ) : null}
        <SelectPrimitive.Icon className="flex shrink-0 in-data-readonly:hidden text-ink-muted transition-transform duration-fast ease-standard in-data-popup-open:rotate-180">
          <Icon name="chevron-down" size={16} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      {loadError ? (
        // What failed describes the trigger while closed, too.
        <span id={`${errorId}trigger`} hidden>
          {loadError.label}
        </span>
      ) : null}
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner
          alignItemWithTrigger={false}
          side="bottom"
          sideOffset={6}
          collisionPadding={8}
          className="z-(--z-layer) outline-none"
        >
          <SelectPrimitive.Popup
            // A failed read holds no options: not a listbox but a small
            // dialog named by what failed, the focus on its retry.
            {...(loadError
              ? { role: "dialog", "aria-labelledby": errorId }
              : {})}
            data-slot="select-content"
            className={cn(
              "w-(--anchor-width) max-w-(--available-width) origin-(--transform-origin) rounded-card bg-surface text-ink shadow-menu outline-none",
              "transition-[opacity,scale] duration-fast ease-standard data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0",
            )}
          >
            {loadError ? (
              <div className="flex flex-col gap-1 p-1">
                <p
                  id={errorId}
                  data-slot="select-load-error"
                  className="m-0 flex items-start gap-2 px-3 py-2 text-[13px] leading-5 font-[540] break-words text-bad"
                >
                  <Icon name="error" size={16} className="mt-0.5 shrink-0" />
                  <span className="min-w-0">{loadError.label}</span>
                </p>
                {loadError.onRetry ? (
                  <button
                    type="button"
                    data-slot="select-retry"
                    onClick={loadError.onRetry}
                    className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-control px-3 py-2 text-left text-base font-[560] text-ink outline-none select-none max-phone:min-h-11 phone:text-sm hover:bg-fill focus-visible:bg-fill focus-visible:focus-ring"
                  >
                    <Icon
                      name="refresh"
                      size={16}
                      className="shrink-0 text-ink-muted"
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {loadError.retryLabel}
                    </span>
                  </button>
                ) : null}
              </div>
            ) : (
              <SelectPrimitive.List className="max-h-[min(var(--available-height),20rem)] scroll-py-1 overflow-y-auto overscroll-contain p-1">
                {groupRuns(options).map((run, index) =>
                  run.group === undefined ? (
                    <Fragment key={`${index}:`}>
                      {run.entries.map(item)}
                    </Fragment>
                  ) : (
                    <SelectPrimitive.Group
                      key={`${index}:${run.group}`}
                      data-slot="select-group"
                      className="not-first:mt-1 not-first:border-t not-first:border-line-soft not-first:pt-1"
                    >
                      <SelectPrimitive.GroupLabel
                        data-slot="select-group-label"
                        className="eyebrow px-3 pt-2 pb-1 leading-4 break-words text-ink-muted select-none"
                      >
                        {run.group}
                      </SelectPrimitive.GroupLabel>
                      {run.entries.map(item)}
                    </SelectPrimitive.Group>
                  ),
                )}
              </SelectPrimitive.List>
            )}
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
