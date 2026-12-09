"use client";

import { useRef, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon } from "./icon";
import { Input } from "./input";

/*
 * The bar above a table (spec "Data table"): a search field, filters
 * (Selects or SegmentedControls), the result count at the end and
 * optional actions. A search landmark (role="search") named by its label,
 * not role="toolbar": its controls are reached with Tab, as on a form.
 *
 * Nothing has a fixed width: the search field takes the room left (at
 * least 16 rem, at most 24 rem beside filters), and the row wraps, so
 * long German labels and a 375 px screen push items onto a new line
 * instead of cutting them. The count is a polite live region: a screen
 * reader hears "3 of 40" once the typing settles.
 *
 * The search field is the Input with a search glyph at the start and,
 * while it holds text, a clear button at the end (Escape clears too).
 * Clearing keeps the focus in the field.
 */

export type ToolbarSearch = {
  value: string;
  onValueChange: (value: string) => void;
  /** The field's accessible name. */
  label: string;
  placeholder?: string;
  /** The clear button's name. */
  clearLabel: string;
};

export type ToolbarProps = {
  /** The search landmark's name. */
  label: string;
  search?: ToolbarSearch;
  /** Selects or SegmentedControls. */
  filters?: ReactNode;
  /** "12 of 40", announced politely as it changes. */
  count?: string;
  actions?: ReactNode;
  className?: string;
} & NativeAttributes;

export function Toolbar({
  label,
  search,
  filters,
  count,
  actions,
  className,
  ...native
}: ToolbarProps) {
  return (
    <div
      {...native}
      role="search"
      aria-label={label}
      data-slot="toolbar"
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2.5",
        className,
      )}
    >
      {search ? <SearchField {...search} /> : null}
      {filters ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {filters}
        </div>
      ) : null}
      {count !== undefined || actions ? (
        <div className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-2">
          {count !== undefined ? (
            <span
              aria-live="polite"
              className="text-[13px] leading-5 break-words text-ink-muted tabular-nums"
            >
              {count}
            </span>
          ) : null}
          {actions}
        </div>
      ) : null}
    </div>
  );
}

function SearchField({
  value,
  onValueChange,
  label,
  placeholder,
  clearLabel,
}: ToolbarSearch) {
  const input = useRef<HTMLInputElement>(null);
  const clear = () => {
    onValueChange("");
    input.current?.focus();
  };
  return (
    <div
      data-slot="toolbar-search"
      className="relative flex min-w-0 grow basis-64 phone:max-w-sm"
    >
      <Icon
        name="search"
        size={16}
        className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
      />
      <Input
        ref={input}
        type="search"
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            event.stopPropagation();
            onValueChange("");
          }
        }}
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        className="ps-10 pe-11 text-ellipsis [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value ? (
        <button
          type="button"
          aria-label={clearLabel}
          onClick={clear}
          className={cn(
            "absolute end-1.5 top-1/2 grid size-8 -translate-y-1/2 max-phone:end-0.5 max-phone:size-10 cursor-pointer place-items-center rounded-full text-ink-muted",
            "transition-colors duration-fast ease-standard outline-none hover:bg-fill hover:text-ink focus-visible:focus-ring focus-visible:outline-offset-0",
          )}
        >
          <Icon name="close" size={16} />
        </button>
      ) : null}
    </div>
  );
}
