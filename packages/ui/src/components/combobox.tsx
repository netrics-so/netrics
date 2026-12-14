"use client";

import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { useMemo, useState } from "react";

import { cn } from "#lib/cn";
import { useLayer } from "#lib/layer-stack";
import type { ChoiceValueProps } from "#lib/choice";
import type { NativeAttributes } from "#lib/native";

import { Button } from "./button";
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
 * Like Select it is controlled (`value`, `onValueChange`) or uncontrolled
 * (`defaultValue`, e.g. in a server form with `name`), never both, and
 * `readOnly` shows the value legibly without a chevron or a popup.
 *
 * `multiple` chooses several: the options stay open as they are ticked,
 * the trigger shows the caller's `summary` ("3 of 500 columns chosen"),
 * and two quiet buttons tick or untick every option the search shows.
 * Chosen values that are not among the options are kept as they are.
 *
 * A single value that is not among the options (a deleted dataset) is not
 * hidden behind the placeholder: the trigger reads `unavailableLabel`, so
 * the form can say what to do about it.
 *
 * The popup is as wide as the trigger and at least 20 rem (a narrow
 * trigger in an editor pane does not squeeze the second lines), never
 * wider than the window.
 *
 * `required`, as on Select: the form cannot be sent without a value
 * (native validation on Base UI's hidden input; with `multiple`, at
 * least one) and the trigger is aria-required. A form that checks its
 * fields itself and says what is missing through Field sets noValidate.
 *
 * Speed: the options are compared by content, so a caller that rebuilds
 * the same list on every render does not make the search work again; the
 * folded search text is computed once per list.
 */

export type ComboboxOption = {
  value: string;
  label: string;
  /** A second, quieter line (where the option comes from). */
  description?: string;
  disabled?: boolean;
};

/** Single: one value, or null for none (the placeholder shows). */
type SingleProps = ChoiceValueProps & {
  multiple?: false;
  summary?: never;
  selectShownLabel?: never;
  clearShownLabel?: never;
};

/** Several values, controlled or uncontrolled, never both. */
type ManyValueProps =
  | {
      /** The chosen values (controlled). */
      value: readonly string[];
      onValueChange: (value: string[]) => void;
      defaultValue?: never;
    }
  | {
      /** The initially chosen values (uncontrolled). */
      defaultValue?: readonly string[];
      value?: never;
      onValueChange?: (value: string[]) => void;
    };

type ManyProps = ManyValueProps & {
  multiple: true;
  /**
   * What the trigger reads while closed ("3 of 500 columns chosen"),
   * or how to say it for the chosen values (uncontrolled).
   */
  summary: string | ((chosen: readonly string[]) => string);
  /** Ticks every option the search shows ("Select all shown"). */
  selectShownLabel: string;
  /** Unticks every option the search shows ("Clear shown"). */
  clearShownLabel: string;
};

type ValueProps = SingleProps | ManyProps;

export type ComboboxProps = ValueProps &
  NativeAttributes & {
    options: ComboboxOption[];
    /** The search field's name and placeholder ("Search datasets"). */
    searchLabel: string;
    /** Shown when nothing matches the search. */
    emptyLabel: string;
    /** Shown while nothing is chosen (single). */
    placeholder?: string;
    /**
     * Read on the trigger when the chosen value (single) is not among the
     * options, such as a deleted dataset; without it, the value itself.
     */
    unavailableLabel?: string;
    disabled?: boolean;
    /** Legible but cannot be changed: no chevron, no popup. */
    readOnly?: boolean;
    /** For form submission (Base UI's hidden input carries the value). */
    name?: string;
    /** The form cannot be sent without a value; see above. */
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

/** The options as a stable list: the same content keeps the same list. */
function useStableOptions(options: ComboboxOption[]): ComboboxOption[] {
  const key = options
    .map(
      (option) =>
        `${option.value}\u0001${option.label}\u0001${option.description ?? ""}\u0001${option.disabled ? 1 : 0}`,
    )
    .join("\u0002");
  // Keyed on the content, not the array's identity: callers may rebuild it.
  return useMemo(() => options, [key]);
}

export function Combobox(props: ComboboxProps) {
  const {
    options: given,
    searchLabel,
    emptyLabel,
    placeholder,
    unavailableLabel,
    disabled,
    readOnly,
    name,
    required,
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    className,
    multiple,
    value: controlled,
    defaultValue,
    onValueChange,
    summary,
    selectShownLabel,
    clearShownLabel,
    ...native
  } = props;
  const options = useStableOptions(given);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [own, setOwn] = useState<string | null | readonly string[]>(
    defaultValue ?? (multiple ? [] : null),
  );
  const value = controlled !== undefined ? controlled : own;
  const chosen: readonly string[] = multiple
    ? ((value as readonly string[] | null) ?? [])
    : [];
  const single = multiple ? null : ((value as string | null) ?? null);
  const change = (next: string | string[]) => {
    if (controlled === undefined) setOwn(next);
    (onValueChange as ((next: string | string[]) => void) | undefined)?.(next);
  };
  // In the layer stack while open, as the Select: a press outside that
  // closes the popup does not also close the flyout it sits in.
  const ignores = useLayer(open);
  const { byValue, values, searchable } = useMemo(
    () => ({
      byValue: new Map(options.map((option) => [option.value, option])),
      values: options.map((option) => option.value),
      // Folded once per list, not on every keystroke.
      searchable: options.map(
        (option) =>
          [
            option.value,
            folded(option.label + " " + (option.description ?? "")),
          ] as const,
      ),
    }),
    [options],
  );
  const shown = useMemo(() => {
    const words = folded(query).split(/\s+/).filter(Boolean);
    if (!words.length) return values;
    return searchable
      .filter(([, text]) => words.every((word) => text.includes(word)))
      .map(([item]) => item);
  }, [values, searchable, query]);
  const unavailable = single !== null && !byValue.has(single);
  const label = multiple
    ? typeof summary === "function"
      ? summary(chosen)
      : summary
    : single !== null
      ? (byValue.get(single)?.label ?? unavailableLabel ?? single)
      : null;
  /** Sets the chosen values; those not among the options stay chosen. */
  const setMany = (next: Set<string>) =>
    change([
      ...chosen.filter((item) => !byValue.has(item)),
      ...values.filter((option) => next.has(option)),
    ]);
  return (
    <ComboboxPrimitive.Root<string, boolean | undefined>
      multiple={multiple}
      items={values}
      filteredItems={shown}
      itemToStringLabel={(item: string) => byValue.get(item)?.label ?? item}
      value={(multiple ? chosen : single) as never}
      onValueChange={(next: unknown) => {
        if (multiple) change((next as string[] | null) ?? []);
        else if (typeof next === "string") change(next);
      }}
      inputValue={query}
      onInputValueChange={(next) => setQuery(next)}
      // Read-only: Base UI would still open it; it stays shut, as Select.
      open={open && !readOnly}
      onOpenChange={(next, details) => {
        if (next && readOnly) return;
        if (!next && ignores(details)) return;
        setOpen(next);
        if (!next) setQuery("");
      }}
      disabled={disabled}
      readOnly={readOnly}
      name={name}
      required={required}
    >
      <ComboboxPrimitive.Trigger
        {...native}
        id={id}
        aria-describedby={describedBy}
        aria-invalid={invalid === true || invalid === "true" || undefined}
        aria-required={required || undefined}
        aria-readonly={readOnly || undefined}
        data-readonly={readOnly || undefined}
        data-unavailable={unavailable || undefined}
        data-slot="combobox-trigger"
        className={cn(
          FIELD_BOX,
          "flex h-11 cursor-pointer items-center justify-between gap-2 pr-3 pl-3.5 text-left",
          "data-popup-open:field-focus data-disabled:cursor-not-allowed data-disabled:bg-subtle data-disabled:opacity-45",
          // Read-only: the Select's read-only look, no chevron, no hover.
          "data-readonly:cursor-default data-readonly:bg-subtle data-readonly:hover:shadow-[inset_0_0_0_1px_var(--line)]",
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
        <span className="flex shrink-0 in-data-readonly:hidden text-ink-muted transition-transform duration-fast ease-standard in-data-popup-open:rotate-180">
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
              "flex w-[max(var(--anchor-width),20rem)] max-w-(--available-width) min-w-0 origin-(--transform-origin) flex-col rounded-card bg-surface text-ink shadow-menu outline-none",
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
                {/* 44 px on touch layouts, as Actions' buttons. */}
                <Button
                  type="button"
                  variant="ghost"
                  size="small"
                  className="max-phone:h-11"
                  onClick={() => setMany(new Set([...chosen, ...shown]))}
                >
                  {selectShownLabel}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="small"
                  className="max-phone:h-11"
                  onClick={() => {
                    const hidden = new Set(shown);
                    setMany(
                      new Set(chosen.filter((item) => !hidden.has(item))),
                    );
                  }}
                >
                  {clearShownLabel}
                </Button>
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
                    className="flex min-h-10 cursor-pointer items-center gap-2 rounded-control px-3 py-2 text-base outline-none select-none max-phone:min-h-11 phone:text-sm data-highlighted:bg-fill data-selected:font-[560] data-disabled:cursor-not-allowed data-disabled:opacity-45"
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
