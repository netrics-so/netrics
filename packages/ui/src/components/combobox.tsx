"use client";

import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { useMemo, useState } from "react";

import { cn } from "#lib/cn";
import { useLayer } from "#lib/layer-stack";
import type { NativeAttributes } from "#lib/native";

import { Icon } from "./icon";
import { FIELD_BOX } from "./input";

/*
 * A Select with a search field (Base UI Combobox, its input inside the
 * popup): for long lists, such as a workspace's 70 datasets or a table's
 * 500 columns. The trigger is the Select's 44 px box; the popup holds the
 * search field, then the options that match it (label or description),
 * each with an optional second line that tells two equal names apart
 * (the connection a dataset comes from).
 *
 * `multiple` chooses several: the options stay open as they are ticked,
 * the trigger shows the caller's `summary` ("3 of 500 columns"), and two
 * quiet buttons tick or untick every option the search shows.
 *
 * `required` only marks the trigger (aria-required): the form checks the
 * value and says what is missing through Field, at the visible trigger.
 * A browser's own message would point at Base UI's hidden input.
 */

export type ComboboxOption = {
  value: string;
  label: string;
  /** A second, quieter line (where the option comes from). */
  description?: string;
  disabled?: boolean;
};

type ValueProps =
  | {
      multiple?: false;
      /** The chosen value; null shows the placeholder. */
      value: string | null;
      onValueChange: (value: string) => void;
      summary?: never;
      selectShownLabel?: never;
      clearShownLabel?: never;
    }
  | {
      multiple: true;
      /** The chosen values, in the options' order or any. */
      value: readonly string[];
      onValueChange: (value: string[]) => void;
      /** What the trigger reads while closed ("3 of 500 columns"). */
      summary: string;
      /** Ticks every option the search shows ("Select all shown"). */
      selectShownLabel: string;
      /** Unticks every option the search shows ("Clear shown"). */
      clearShownLabel: string;
    };

export type ComboboxProps = ValueProps &
  NativeAttributes & {
    options: ComboboxOption[];
    /** The search field's name and placeholder ("Search datasets"). */
    searchLabel: string;
    /** Shown when nothing matches the search. */
    emptyLabel: string;
    /** Shown while nothing is chosen (single). */
    placeholder?: string;
    disabled?: boolean;
    /** Marks the trigger as required (aria-required); see above. */
    required?: boolean;
    /** Set by Field: the trigger's id, description and invalid state. */
    id?: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean | "true" | "false";
    /** A name when no Field labels it. */
    "aria-label"?: string;
    className?: string;
  };

/** Lower case without accents, so "Gross" finds "Groß" and "Größe". */
function folded(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ß/g, "ss")
    .toLocaleLowerCase();
}

export function Combobox(props: ComboboxProps) {
  const {
    options,
    searchLabel,
    emptyLabel,
    placeholder,
    disabled,
    required,
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    className,
    multiple,
    value,
    onValueChange,
    summary,
    selectShownLabel,
    clearShownLabel,
    ...native
  } = props;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // In the layer stack while open, as the Select: a press outside that
  // closes the popup does not also close the flyout it sits in.
  const ignores = useLayer(open);
  const byValue = useMemo(
    () => new Map(options.map((option) => [option.value, option])),
    [options],
  );
  const values = useMemo(
    () => options.map((option) => option.value),
    [options],
  );
  const shown = useMemo(() => {
    const words = folded(query).split(/\s+/).filter(Boolean);
    if (!words.length) return values;
    return options
      .filter((option) => {
        const text = folded(option.label + " " + (option.description ?? ""));
        return words.every((word) => text.includes(word));
      })
      .map((option) => option.value);
  }, [options, values, query]);
  const label = multiple
    ? summary
    : value !== null
      ? (byValue.get(value)?.label ?? null)
      : null;
  const setMany = (next: Set<string>) =>
    multiple && onValueChange(values.filter((option) => next.has(option)));
  return (
    <ComboboxPrimitive.Root<string, boolean | undefined>
      multiple={multiple}
      items={values}
      filteredItems={shown}
      itemToStringLabel={(item: string) => byValue.get(item)?.label ?? item}
      value={value as never}
      onValueChange={(next: unknown) => {
        if (multiple) onValueChange((next as string[] | null) ?? []);
        else if (typeof next === "string") onValueChange(next);
      }}
      inputValue={query}
      onInputValueChange={(next) => setQuery(next)}
      open={open}
      onOpenChange={(next, details) => {
        if (!next && ignores(details)) return;
        setOpen(next);
        if (!next) setQuery("");
      }}
      disabled={disabled}
    >
      <ComboboxPrimitive.Trigger
        {...native}
        id={id}
        aria-describedby={describedBy}
        aria-invalid={invalid === true || invalid === "true" || undefined}
        aria-required={required || undefined}
        data-slot="combobox-trigger"
        className={cn(
          FIELD_BOX,
          "flex h-11 cursor-pointer items-center justify-between gap-2 pr-3 pl-3.5 text-left",
          "data-popup-open:field-focus data-disabled:cursor-not-allowed data-disabled:bg-subtle data-disabled:opacity-45",
          className,
        )}
      >
        <span
          data-slot="combobox-value"
          data-placeholder={label === null || undefined}
          className="min-w-0 flex-1 truncate data-placeholder:text-ink-muted"
        >
          {label ?? placeholder}
        </span>
        <span className="flex shrink-0 text-ink-muted transition-transform duration-fast ease-standard in-data-popup-open:rotate-180">
          <Icon name="chevron-down" size={16} />
        </span>
      </ComboboxPrimitive.Trigger>
      <ComboboxPrimitive.Portal>
        <ComboboxPrimitive.Positioner
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="z-(--z-layer) outline-none"
        >
          <ComboboxPrimitive.Popup
            data-slot="combobox-content"
            aria-label={searchLabel}
            className={cn(
              "flex w-(--anchor-width) max-w-(--available-width) min-w-0 origin-(--transform-origin) flex-col rounded-card bg-surface text-ink shadow-menu outline-none",
              "transition-[opacity,scale] duration-fast ease-standard data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0",
            )}
          >
            <div className="flex items-center gap-2 border-b border-line-soft px-3.5">
              <Icon
                name="search"
                size={16}
                className="shrink-0 text-ink-muted"
              />
              <ComboboxPrimitive.Input
                data-slot="combobox-search"
                aria-label={searchLabel}
                placeholder={searchLabel}
                className="h-11 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-muted phone:text-sm"
              />
            </div>
            {multiple && shown.length > 0 ? (
              <div className="flex flex-wrap gap-1 border-b border-line-soft p-1">
                <button
                  type="button"
                  data-slot="combobox-select-shown"
                  className="h-8 cursor-pointer rounded-control px-3 text-[13px] font-[560] text-ink outline-none hover:bg-fill focus-visible:focus-ring-inset"
                  onClick={() => setMany(new Set([...value, ...shown]))}
                >
                  {selectShownLabel}
                </button>
                <button
                  type="button"
                  data-slot="combobox-clear-shown"
                  className="h-8 cursor-pointer rounded-control px-3 text-[13px] font-[560] text-ink outline-none hover:bg-fill focus-visible:focus-ring-inset"
                  onClick={() => {
                    const hidden = new Set(shown);
                    setMany(new Set(value.filter((item) => !hidden.has(item))));
                  }}
                >
                  {clearShownLabel}
                </button>
              </div>
            ) : null}
            <ComboboxPrimitive.Empty
              data-slot="combobox-empty"
              className="px-3.5 py-3 text-sm text-ink-muted empty:hidden"
            >
              {emptyLabel}
            </ComboboxPrimitive.Empty>
            <ComboboxPrimitive.List className="max-h-[min(var(--available-height),20rem)] scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:hidden">
              {(item: string, index: number) => {
                const option = byValue.get(item)!;
                return (
                  <ComboboxPrimitive.Item
                    key={item}
                    value={item}
                    index={index}
                    disabled={option.disabled}
                    data-slot="combobox-item"
                    className="flex min-h-10 cursor-pointer items-center gap-2 rounded-control px-3 py-2 text-base outline-none select-none phone:text-sm data-highlighted:bg-fill data-selected:font-[560] data-disabled:cursor-not-allowed data-disabled:opacity-45"
                  >
                    {/* Named by both lines, as shown (the space between
                        them is for the name; the column ignores it). */}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span
                        data-slot="combobox-item-label"
                        className="break-words hyphens-auto"
                      >
                        {option.label}
                      </span>{" "}
                      {option.description ? (
                        <span
                          data-slot="combobox-item-description"
                          className="text-[13px] font-normal break-words hyphens-auto text-ink-muted"
                        >
                          {option.description}
                        </span>
                      ) : null}
                    </span>
                    <ComboboxPrimitive.ItemIndicator className="flex shrink-0">
                      <Icon name="check" size={16} />
                    </ComboboxPrimitive.ItemIndicator>
                  </ComboboxPrimitive.Item>
                );
              }}
            </ComboboxPrimitive.List>
          </ComboboxPrimitive.Popup>
        </ComboboxPrimitive.Positioner>
      </ComboboxPrimitive.Portal>
    </ComboboxPrimitive.Root>
  );
}
