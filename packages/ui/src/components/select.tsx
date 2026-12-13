"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import { useState } from "react";

import { cn } from "#lib/cn";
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
 * The popup lives in a portal, so a flyout or any overflow box cannot
 * clip it. It opens below the trigger (above when there is no room), as
 * wide as the trigger and never wider than the viewport; long option
 * labels wrap; many options scroll inside it.
 */

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type ValueProps =
  | {
      /** The chosen value (controlled); null shows the placeholder. */
      value: string | null;
      onValueChange: (value: string) => void;
      defaultValue?: never;
    }
  | {
      /** The initially chosen value (uncontrolled, e.g. in a server form). */
      defaultValue?: string | null;
      value?: never;
      onValueChange?: (value: string) => void;
    };

export type SelectProps = ValueProps &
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
    required?: boolean;
    /** Set by Field: the trigger's id, description and invalid state. */
    id?: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean | "true" | "false";
    /** A name when no Field labels it. */
    "aria-label"?: string;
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
  className,
  ...native
}: SelectProps) {
  // In the layer stack while open: a press outside that closes the popup
  // does not also close the flyout or modal it sits in (lib/layer-stack).
  const [open, setOpen] = useState(false);
  const ignores = useLayer(open);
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
      onValueChange={(next) => {
        if (next !== null) onValueChange?.(next);
      }}
      disabled={disabled}
      readOnly={readOnly}
      name={name}
      required={required}
    >
      <SelectPrimitive.Trigger
        {...native}
        id={id}
        aria-describedby={describedBy}
        aria-invalid={invalid === true || invalid === "true" || undefined}
        data-slot="select-trigger"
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
        <SelectPrimitive.Icon className="flex shrink-0 in-data-readonly:hidden text-ink-muted transition-transform duration-fast ease-standard in-data-popup-open:rotate-180">
          <Icon name="chevron-down" size={16} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner
          alignItemWithTrigger={false}
          side="bottom"
          sideOffset={6}
          collisionPadding={8}
          className="z-(--z-layer) outline-none"
        >
          <SelectPrimitive.Popup
            data-slot="select-content"
            className={cn(
              "w-(--anchor-width) max-w-(--available-width) origin-(--transform-origin) rounded-card bg-surface text-ink shadow-menu outline-none",
              "transition-[opacity,scale] duration-fast ease-standard data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0",
            )}
          >
            <SelectPrimitive.List className="max-h-[min(var(--available-height),20rem)] scroll-py-1 overflow-y-auto overscroll-contain p-1">
              {options.map((option) => (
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
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
