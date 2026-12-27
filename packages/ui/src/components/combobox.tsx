"use client";

import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { cn } from "#lib/cn";
import { groupRuns } from "#lib/group-runs";
import { useLayer } from "#lib/layer-stack";
import type { ChoiceValueProps } from "#lib/choice";
import type { NativeAttributes } from "#lib/native";

import { Button } from "./button";
import { Icon } from "./icon";
import { FIELD_BOX } from "./input";
import { SpinnerMark } from "./spinner";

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
 * and two quiet buttons tick or untick every option the search shows,
 * except a disabled one, which keeps its state.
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
 *
 * A caller's search (`search`), for lists that live elsewhere, such as a
 * shared filter's 5,000 values that the server searches in pages of 100:
 * the search field is the caller's, the options are shown as given (not
 * filtered here), and the popup gains
 * - a status row, a polite live region always in the popup: the
 *   caller's `loadingLabel` while `loading` or `more.loading`, else
 *   `statusLabel` ("100 of 5,000 values"), so a new search's count and a
 *   new page are announced;
 * - `more`, a last row after the listbox ("Show 100 more"): a button,
 *   an action and not a result. Enter or a press loads, the popup stays
 *   open and the focus stays on it while it loads (aria-disabled, not
 *   disabled); the new rows are appended, so the list keeps its scroll
 *   position and the highlighted option its place. When it goes away
 *   under the focus (the last page), the focus goes back to the search;
 * - `loadError`: what failed, in the status row in place of the count;
 *   with `retryLabel` and `onRetry` the last row becomes its retry,
 *   without them (a failure a retry cannot mend, such as a role that may
 *   not read the values) there is none. It works without `search` too
 *   (a list read once that failed): the popup then has the status row
 *   and the retry, and the options it still holds stay offered. Either
 *   way the trigger shows an error mark and is described by the label
 *   while closed, as Select's;
 * - `createOption`: the typed text as an option with the value's own
 *   label ("4711"), offered last while no option has its value, so a
 *   value that is not in the list (or not loaded yet) can be taken. Its
 *   row reads `createLabel(label)` ("Use “4711”"), so it is heard as an
 *   action; once chosen, the trigger reads the label itself. It is not
 *   one of the shown options that "Select all shown" ticks.
 *
 * What can be chosen is what was seen or heard: `loading` means the
 * caller is reading a new search whose answer replaces the list. Until
 * it is in, the old rows stay in sight (the list does not collapse under
 * the keyboard) but are not options (an `aria-hidden` copy): the listbox
 * is empty, so nothing is highlighted, Enter takes nothing, and "Select
 * all shown" / "Clear shown" do nothing (aria-disabled). For assistive
 * technology the status row is the signal: it says `loadingLabel` from
 * the first keystroke until the answer is in. When the answer arrives,
 * no option is highlighted (Base UI 1.9 keeps a highlight by position,
 * which would land on another value; it offers no way to move it to the
 * same value): the status row announces the new count and the arrows
 * start from the top. A page of `more` (`more.loading`) only appends, so
 * the rows stay options and the highlight stays on its value.
 *
 * A tick (multiple) keeps the search and the pages loaded, so several
 * values can be ticked from one search. Without `search` none of it
 * applies and nothing changes. With it, a single value chosen from an
 * earlier page keeps its label on the trigger.
 *
 * `labelOf`: the label of a chosen value the options do not hold (a
 * saved value not on the loaded page), or null when it no longer exists,
 * which reads `unavailableLabel` (single: the trigger; with `multiple` the
 * Combobox does not call it: the caller's `summary` does). It works with
 * or without `search`. `valueDescription` (single): a quiet text after
 * the chosen value on the trigger, such as "not in the data yet" for a
 * typed value the data does not hold; heard after a comma.
 */

export type ComboboxOption = {
  value: string;
  label: string;
  /** A second, quieter line (where the option comes from). */
  description?: string;
  disabled?: boolean;
  /**
   * The heading of the options it belongs to ("Models", "Tables"):
   * consecutive options with one group are listed under its label, a
   * search keeps each match under it and leaves out a group with none.
   */
  group?: string;
  /**
   * A mark before the label (a source's ConnectorMark), in a 28 px slot:
   * decorative (`aria-hidden`), so the label must say what it is. Shown
   * on the trigger with the chosen option too. When any option has one,
   * every row keeps the slot, so the labels line up.
   */
  leading?: ReactNode;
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

/** `createLabel` is required with `createOption`. */
type CreateProps =
  | { createOption?: undefined; createLabel?: undefined }
  | {
      /**
       * With `search`: the typed text as an option (the value and its own
       * label), or null for none; offered last while no option has its
       * value.
       */
      createOption: (search: string) => ComboboxOption | null;
      /** The created option's row, as an action: `Use “${label}”`. */
      createLabel: (label: string) => string;
    };

/** `loadingLabel` is required with `loading`. */
type LoadingProps =
  | { loading?: undefined; loadingLabel?: string }
  | {
      /** The caller is reading options: a status row says so. */
      loading: boolean;
      /** The status row's words while loading ("Loading values…"). */
      loadingLabel: string;
    };

export type ComboboxProps = ValueProps &
  LoadingProps &
  CreateProps &
  NativeAttributes & {
    /**
     * The caller searches (on the server, say): the search field's text
     * and its changes. The options are then shown as given.
     */
    search?: { value: string; onValueChange: (value: string) => void };
    /**
     * With `search`: what the status row says when not loading, such as
     * the count ("100 of 5,000 values"); announced when it changes.
     */
    statusLabel?: string;
    /** With `search`: a last row that loads more ("Show 100 more"). */
    more?: { label: string; onLoad: () => void; loading?: boolean };
    /**
     * Reading failed. `label` takes the status row and describes the
     * trigger (which shows an error mark); with `retryLabel` and `onRetry`
     * the last row is a retry, without them (a retry cannot mend it) there
     * is none. With or without `search`; the options given stay offered.
     */
    loadError?:
      | { label: string; retryLabel: string; onRetry: () => void }
      | { label: string; retryLabel?: undefined; onRetry?: undefined };
    /**
     * The label of a chosen value the options do not hold, or null when
     * it no longer exists (single: `unavailableLabel`).
     */
    labelOf?: (value: string) => string | null;
    /**
     * Single: a quiet text after the chosen value on the trigger ("not in
     * the data yet"), or null for none.
     */
    valueDescription?: (value: string) => string | null;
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

/** A group's label in the list (and over the old rows while a search is read). */
const GROUP_LABEL =
  "eyebrow px-3 pt-2 pb-1 leading-4 break-words text-ink-muted select-none";

/** An option's row (and an old row shown while a search is read). */
const ROW =
  "flex min-h-10 cursor-pointer items-center gap-2 rounded-control px-3 py-2 text-base outline-none select-none max-phone:min-h-11 phone:text-sm data-highlighted:bg-fill data-selected:font-[560] data-disabled:cursor-not-allowed data-disabled:opacity-45";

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
        `${option.value}\u0001${option.label}\u0001${option.description ?? ""}\u0001${option.disabled ? 1 : 0}\u0001${option.group ?? ""}`,
    )
    .join("\u0002");
  // Keyed on the content, not the array's identity: callers may rebuild it.
  // A leading mark is a node, not content: it is read from the latest
  // options each render (markOf), never from this cached list.
  return useMemo(() => options, [key]);
}

/** An option's mark: a 28 px slot before the label, decorative. */
function Leading({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      data-slot="combobox-item-leading"
      className="-my-1 flex size-7 shrink-0 items-center justify-center"
    >
      {children}
    </span>
  );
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
    search,
    loading,
    loadingLabel,
    statusLabel,
    more,
    loadError,
    createOption,
    createLabel,
    labelOf,
    valueDescription,
    ...native
  } = props;
  const options = useStableOptions(given);
  // The marks of the latest options: a node changes without the list's
  // content changing (another connector's mark for the same value).
  const marks = new Map(given.map((option) => [option.value, option.leading]));
  const markOf = (item: string) => marks.get(item);
  const [open, setOpen] = useState(false);
  const errorId = useId();
  const [ownQuery, setOwnQuery] = useState("");
  const query = search ? search.value : ownQuery;
  const setQuery = (next: string) => {
    if (!search) setOwnQuery(next);
    else if (next !== search.value) search.onValueChange(next);
  };
  // The label of the single value last chosen here: with a caller's
  // search it may come from a page the options no longer hold.
  const [picked, setPicked] = useState<ComboboxOption | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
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
  // A new search is being read: its old rows are shown, not offered.
  const searching = !!search && !!loading;
  const created =
    search && createOption && !searching ? createOption(search.value) : null;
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
  // Offered while no option has its value; not one of the shown options.
  const offered = created && !byValue.has(created.value) ? created : null;
  const shown = useMemo(() => {
    // The caller searched: shown as given.
    if (search) return values;
    const words = folded(query).split(/\s+/).filter(Boolean);
    if (!words.length) return values;
    return searchable
      .filter(([, text]) => words.every((word) => text.includes(word)))
      .map(([item]) => item);
  }, [values, searchable, query, search]);
  const listed = searching ? [] : offered ? [...shown, offered.value] : shown;
  // Grouped: Base UI takes the items and the shown ones as groups of
  // consecutive options with one group (a created option has none).
  const grouped = useMemo(
    () => options.some((option) => option.group !== undefined),
    [options],
  );
  const marked = useMemo(
    () => given.some((option) => option.leading !== undefined),
    [given],
  );
  const inGroups = (items: string[]) =>
    groupRuns(
      items.map((item) => ({
        item,
        group: item === offered?.value ? undefined : byValue.get(item)?.group,
      })),
    ).map((run) => ({
      value: run.group ?? "",
      items: run.entries.map((entry) => entry.item),
    }));
  const allItems = searching
    ? []
    : offered
      ? [...values, offered.value]
      : values;
  // What "Select all shown" and "Clear shown" change: a disabled option
  // (taken elsewhere, locked) keeps its state, as it does under a click.
  const changeable = shown.filter((item) => !byValue.get(item)?.disabled);
  const optionOf = (item: string) =>
    item === offered?.value ? offered : byValue.get(item)!;
  // Only with a caller's search: without it a value the options drop
  // reads unavailableLabel, as in stage 2.
  const pickedLabel =
    search && single !== null && picked?.value === single
      ? picked.label
      : undefined;
  const callerLabel =
    single !== null && !byValue.has(single) && pickedLabel === undefined
      ? (labelOf?.(single) ?? undefined)
      : undefined;
  const unavailable =
    single !== null &&
    !byValue.has(single) &&
    pickedLabel === undefined &&
    callerLabel === undefined;
  const label = multiple
    ? typeof summary === "function"
      ? summary(chosen)
      : summary
    : single !== null
      ? (byValue.get(single)?.label ??
        pickedLabel ??
        callerLabel ??
        unavailableLabel ??
        single)
      : null;
  /** Sets the chosen values; those not among the options stay chosen. */
  const setMany = (next: Set<string>) =>
    change([
      ...chosen.filter((item) => !byValue.has(item)),
      ...values.filter((option) => next.has(option)),
    ]);
  // The last row: the retry of a failed read, else "more". One button
  // for both, so the focus survives a retry that brings "more" back.
  const footer = loadError
    ? loadError.onRetry
      ? { label: loadError.retryLabel, run: loadError.onRetry, busy: false }
      : null
    : search && more
      ? { label: more.label, run: more.onLoad, busy: !!more.loading }
      : null;
  const footerFocused = useRef(false);
  const hasFooter = footer !== null;
  useEffect(() => {
    // The row went away under the focus (the last page): back to the
    // search, not to the page's body.
    if (hasFooter || !footerFocused.current) return;
    footerFocused.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) searchRef.current?.focus();
  }, [hasFooter]);
  const status = loadError
    ? loadError.label
    : !search
      ? null
      : (loading || more?.loading) && loadingLabel
        ? loadingLabel
        : (statusLabel ?? null);
  /** An option's row: its mark, label and second line, and the tick. */
  const row = (item: string, index: number | undefined) => {
    const option = optionOf(item);
    const isCreated = item === offered?.value;
    return (
      <ComboboxPrimitive.Item
        key={item}
        value={item}
        index={index}
        disabled={option.disabled}
        data-slot="combobox-item"
        data-created={isCreated || undefined}
        className={ROW}
      >
        {marked ? (
          <Leading>
            {isCreated ? (
              <Icon name="plus" size={16} className="text-ink-muted" />
            ) : (
              markOf(item)
            )}
          </Leading>
        ) : isCreated ? (
          <Icon name="plus" size={16} className="shrink-0 text-ink-muted" />
        ) : null}
        {/* Named by both lines, as shown (the space between
                        them is for the name; the column ignores it). */}
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            data-slot="combobox-item-label"
            className="break-words hyphens-auto"
          >
            {isCreated ? createLabel!(option.label) : option.label}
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
  };
  return (
    <ComboboxPrimitive.Root<string, boolean | undefined>
      multiple={multiple}
      items={grouped ? inGroups(allItems) : allItems}
      filteredItems={grouped ? inGroups(listed) : listed}
      itemToStringLabel={(item: string) =>
        (item === offered?.value ? offered : byValue.get(item))?.label ?? item
      }
      value={(multiple ? chosen : single) as never}
      onValueChange={(next: unknown) => {
        if (multiple) change((next as string[] | null) ?? []);
        else if (typeof next === "string") {
          setPicked(optionOf(next) ?? null);
          change(next);
        }
      }}
      inputValue={query}
      onInputValueChange={(next, details) => {
        // A pressed option neither becomes the caller's search nor clears
        // it (Base UI clears it after a tick in multiple): the caller
        // would read its first page again and drop the pages loaded.
        if (
          search &&
          (details.reason === "item-press" ||
            (details as { isItemPress?: boolean }).isItemPress)
        )
          return;
        setQuery(next);
      }}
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
        aria-describedby={
          [describedBy, loadError ? `${errorId}trigger` : undefined]
            .filter(Boolean)
            .join(" ") || undefined
        }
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
        {single !== null && markOf(single) !== undefined ? (
          <Leading>{markOf(single)}</Leading>
        ) : null}
        <span
          data-slot="combobox-value"
          data-placeholder={label === null || undefined}
          className="min-w-0 flex-1 truncate data-placeholder:text-ink-muted"
        >
          {label ?? placeholder}
          {single !== null && valueDescription?.(single) ? (
            <span
              data-slot="combobox-value-description"
              className="ml-2 text-[13px] text-ink-muted"
            >
              <span className="sr-only">, </span>
              {valueDescription(single)}
            </span>
          ) : null}
        </span>
        {loadError ? (
          <span
            data-slot="combobox-load-error-mark"
            className="flex shrink-0 text-bad"
          >
            <Icon name="error" size={16} />
          </span>
        ) : null}
        <span className="flex shrink-0 in-data-readonly:hidden text-ink-muted transition-transform duration-fast ease-standard in-data-popup-open:rotate-180">
          <Icon name="chevron-down" size={16} />
        </span>
      </ComboboxPrimitive.Trigger>
      {loadError ? (
        // What failed describes the trigger while closed, too.
        <span id={`${errorId}trigger`} hidden>
          {loadError.label}
        </span>
      ) : null}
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
              "flex max-h-(--available-height) w-[max(var(--anchor-width),20rem)] max-w-(--available-width) min-w-0 origin-(--transform-origin) flex-col rounded-card bg-surface text-ink shadow-menu outline-none",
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
                ref={searchRef}
                data-slot="combobox-search"
                onKeyDown={(event) => {
                  // While a search is read Enter takes nothing (see above);
                  // nor does it close the popup.
                  if (!searching || event.key !== "Enter") return;
                  event.preventDefault();
                  event.preventBaseUIHandler();
                }}
                aria-label={searchLabel}
                placeholder={searchLabel}
                className="h-11 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-muted phone:text-sm"
              />
            </div>
            {multiple && shown.length > 0 ? (
              <div className="flex flex-wrap gap-1 border-b border-line-soft p-1">
                {/* 44 px on touch layouts, as every Button. */}
                <Button
                  type="button"
                  variant="ghost"
                  size="small"
                  aria-disabled={searching || undefined}
                  onClick={() => {
                    if (!searching)
                      setMany(new Set([...chosen, ...changeable]));
                  }}
                >
                  {selectShownLabel}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="small"
                  aria-disabled={searching || undefined}
                  onClick={() => {
                    if (searching) return;
                    const hidden = new Set(changeable);
                    setMany(
                      new Set(chosen.filter((item) => !hidden.has(item))),
                    );
                  }}
                >
                  {clearShownLabel}
                </Button>
              </div>
            ) : null}
            {search || loadError ? (
              // Always there while open, so screen readers announce what
              // changes in it; empty, it takes no room.
              <ComboboxPrimitive.Status
                data-slot="combobox-status"
                data-error={loadError ? "" : undefined}
                className="flex items-center gap-2 border-b border-line-soft px-3.5 py-2 text-[13px] text-ink-muted empty:border-b-0 empty:p-0 data-error:font-[540] data-error:text-bad"
              >
                {(loading || more?.loading) && !loadError ? (
                  <SpinnerMark />
                ) : null}
                {status}
              </ComboboxPrimitive.Status>
            ) : null}
            <ComboboxPrimitive.Empty
              data-slot="combobox-empty"
              className="px-3.5 py-3 text-sm text-ink-muted empty:hidden"
            >
              {/* Not while reading or after a failure: nothing is known. */}
              {(search && loading) || loadError ? null : emptyLabel}
            </ComboboxPrimitive.Empty>
            <ComboboxPrimitive.List className="max-h-[min(var(--available-height),20rem)] min-h-0 scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:hidden">
              {grouped
                ? (group: { value: string; items: string[] }, at: number) => (
                    <ComboboxPrimitive.Group
                      key={`${at}:${group.value}`}
                      items={group.items}
                      data-slot="combobox-group"
                      className="not-first:mt-1 not-first:border-t not-first:border-line-soft not-first:pt-1"
                    >
                      {group.value ? (
                        <ComboboxPrimitive.GroupLabel
                          data-slot="combobox-group-label"
                          className={GROUP_LABEL}
                        >
                          {group.value}
                        </ComboboxPrimitive.GroupLabel>
                      ) : null}
                      <ComboboxPrimitive.Collection>
                        {(item: string) => row(item, undefined)}
                      </ComboboxPrimitive.Collection>
                    </ComboboxPrimitive.Group>
                  )
                : (item: string, index: number) => row(item, index)}
            </ComboboxPrimitive.List>
            {searching && shown.length > 0 ? (
              // The last answer's rows while a new search is read: in
              // sight, so the list does not collapse under the keyboard,
              // but not options (see above): hidden from assistive
              // technology, which hears the status row instead.
              <div
                aria-hidden="true"
                inert
                data-slot="combobox-stale"
                className="max-h-[min(var(--available-height),20rem)] min-h-0 overflow-hidden p-1 opacity-60"
              >
                {shown.map((item, at) => {
                  const option = byValue.get(item)!;
                  // The group labels too, as in the list it stands for.
                  const label =
                    grouped &&
                    option.group !== undefined &&
                    (at === 0 ||
                      byValue.get(shown[at - 1]!)?.group !== option.group)
                      ? option.group
                      : null;
                  const ticked = multiple
                    ? chosen.includes(item)
                    : single === item;
                  return (
                    <Fragment key={item}>
                      {label !== null ? (
                        <div
                          className={cn(
                            GROUP_LABEL,
                            at > 0 && "mt-1 border-t border-line-soft pt-3",
                          )}
                        >
                          {label}
                        </div>
                      ) : null}
                      <div
                        data-selected={ticked || undefined}
                        className={cn(ROW, "cursor-default")}
                      >
                        {marked ? <Leading>{markOf(item)}</Leading> : null}
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="break-words hyphens-auto">
                            {option.label}
                          </span>
                          {option.description ? (
                            <span className="text-[13px] font-normal break-words hyphens-auto text-ink-muted">
                              {option.description}
                            </span>
                          ) : null}
                        </span>
                        {ticked ? (
                          <span className="flex shrink-0">
                            <Icon name="check" size={16} />
                          </span>
                        ) : null}
                      </div>
                    </Fragment>
                  );
                })}
              </div>
            ) : null}
            {footer ? (
              <div className="border-t border-line-soft p-1">
                <button
                  type="button"
                  data-slot="combobox-more"
                  // Busy, it keeps the focus: aria-disabled, not disabled.
                  aria-disabled={footer.busy || undefined}
                  aria-busy={footer.busy || undefined}
                  onFocus={() => (footerFocused.current = true)}
                  onBlur={() => (footerFocused.current = false)}
                  onClick={() => {
                    if (!footer.busy) footer.run();
                  }}
                  onKeyDown={(event) => {
                    // Enter loads, here and not in the listbox (which
                    // would take the highlighted option).
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (!footer.busy) footer.run();
                  }}
                  className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-control px-3 py-2 text-left text-base font-[560] text-ink outline-none select-none max-phone:min-h-11 phone:text-sm hover:bg-fill focus-visible:bg-fill focus-visible:focus-ring aria-disabled:cursor-progress"
                >
                  {footer.busy ? (
                    <SpinnerMark />
                  ) : (
                    <Icon
                      name={loadError ? "refresh" : "chevron-down"}
                      size={16}
                      className="shrink-0 text-ink-muted"
                    />
                  )}
                  <span className="min-w-0 flex-1 break-words">
                    {footer.label}
                  </span>
                </button>
              </div>
            ) : null}
          </ComboboxPrimitive.Popup>
        </ComboboxPrimitive.Positioner>
      </ComboboxPrimitive.Portal>
    </ComboboxPrimitive.Root>
  );
}
