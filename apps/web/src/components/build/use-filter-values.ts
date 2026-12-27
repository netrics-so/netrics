"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { DashboardDataFilter } from "@netrics/domain";
import type { ComboboxOption } from "@netrics/ui/components/combobox";

import { ApiError } from "@/lib/api";
import {
  loadDimensionValues,
  type FilterValuesFrom,
} from "@/lib/dashboard-data-api";
import { enteredValue } from "@/lib/data-editing";
import { filterValueText, hasValueLabels } from "@/lib/filter-values";
import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

/*
 * One shared filter's values for the extended Combobox (spec "Shared
 * Build pieces"): the server searches them in pages of 100.
 *
 * - A search is read 150 ms after the last keystroke (`loading`); a page
 *   ("Show 100 more") at once, appended (`loadingMore`).
 * - Every read is numbered; an answer that is not the newest read's (an
 *   older search, a page asked for before a new search) is dropped, so a
 *   slow answer never replaces a newer one. A pending search's timer is
 *   cleared by the next keystroke, so only the last one is sent. Requests
 *   are not aborted (loadDimensionValues takes no signal): their answers
 *   are ignored.
 * - While a new search is read, the last answer's options stay; the
 *   Combobox shows them but offers none until the answer is in.
 * - Labels: from every page seen, and for the `chosen` values (saved
 *   ones, not on a page) looked up once the first page is in, by
 *   searching each value's text as the Studio's input does (same route,
 *   same permission, four values at a time, at most `LOOKUP_VALUES` of
 *   them: the rest stay unknown). The API searches by "contains" only
 *   (no exact read), so a lookup pages through the matches until it
 *   finds the value exactly or they end, at most `LOOKUP_PAGES` pages;
 *   at that bound it is unknown, not missing (a wrong mark is worse than
 *   none). A lookup whose values changed (or that unmounted) reads no
 *   further page.
 * - `inData(value)`: true when the data has it, false when a lookup
 *   answered that it does not, null while unknown (not looked up yet, a
 *   failed lookup, the bound, or after a 403, when no lookup is tried).
 * - `labelOf(value)`: its label; the value as it reads while unknown or
 *   not in the data (never its JSON); null only for a value not in the
 *   data of a filter that takes no typed values (single: the Combobox
 *   then reads `unavailableLabel`). With `typedValues`, a value not in
 *   the data is not an error: it reads its own text, and `inData` false
 *   lets the field say quietly that it is not in the data yet. Only
 *   then is `typed` returned, the caller's `createOption`: a field
 *   cannot offer typed values without reading them as their own text.
 * - A failed read is `error`; a role that may not read the values (403)
 *   says so and `canRetry` is false (a retry cannot mend it). Typing a
 *   value by hand (`typed`) still works.
 * - `enabled: false` reads nothing, not even the lookups.
 *
 * An option's value is the raw value as JSON (`filterValueKey`), so
 * strings, numbers, booleans and null (unmatched) are told apart; read it
 * back with `filterValueOfKey`.
 */

export const FILTER_VALUES_PAGE = 100;
const DEBOUNCE_MS = 150;
/** Saved values looked up at a time. */
const LOOKUPS_AT_ONCE = 4;
/** Pages of matches a lookup reads at most before it gives up (500 values). */
const LOOKUP_PAGES = 5;
/** Saved values looked up at most (ten rounds); the rest stay unknown. */
const LOOKUP_VALUES = 40;

/** A filter value as a Combobox option's value. */
export function filterValueKey(value: unknown): string {
  return JSON.stringify(value);
}

/** The filter value an option's value stands for. */
export function filterValueOfKey(key: string): unknown {
  return JSON.parse(key);
}

export type FilterValues = {
  options: ComboboxOption[];
  /** How many values match the search on the server. */
  total: number;
  search: string;
  setSearch(text: string): void;
  /** A new search is being read; its answer replaces `options`. */
  loading: boolean;
  /** A page of more is being read; it is appended to `options`. */
  loadingMore: boolean;
  /** Why the last read failed, as a sentence; null when it did not. */
  error: string | null;
  /** Whether `retry` can mend the failure (not for a 403). */
  canRetry: boolean;
  hasMore: boolean;
  loadMore(): void;
  retry(): void;
  /**
   * A chosen value's label: from every page seen or looked up; the value
   * as it reads while unknown; null when the data does not have it and
   * the filter takes no typed values (see above).
   */
  labelOf(value: string): string | null;
  /** Whether the data has the value: true, false, or null while unknown. */
  inData(value: string): boolean | null;
  /**
   * With `typedValues` only: the typed text as an option (`enteredValue`),
   * null when it is none; the Combobox's `createOption`.
   */
  typed?: (search: string) => ComboboxOption | null;
};

/** A field that takes typed values: `typed` is its `createOption`. */
export type TypedFilterValues = FilterValues & {
  typed: (search: string) => ComboboxOption | null;
};

type FilterValuesOptions = {
  enabled?: boolean;
  /** The chosen (saved) values, as option values: their labels are looked up. */
  chosen?: readonly string[];
};

type Page = {
  values: unknown[];
  labels: (string | undefined)[];
  total: number;
};
type Failure = { what: "search" | "page"; forbidden: boolean };

/** A 403: the role lacks `data:query`; a retry cannot mend it. */
const failure = (what: Failure["what"], error: unknown): Failure => ({
  what,
  forbidden: error instanceof ApiError && error.status === 403,
});

/**
 * The field takes typed values (`typedValues: true`): a value not in the
 * data reads its own text, never null, and `typed` is returned for the
 * Combobox's `createOption`.
 */
export function useFilterValues(
  workspaceId: string,
  filter: DashboardDataFilter,
  from: Omit<FilterValuesFrom, "filterId">,
  options: FilterValuesOptions & { typedValues: true },
): TypedFilterValues;
export function useFilterValues(
  workspaceId: string,
  filter: DashboardDataFilter,
  from: Omit<FilterValuesFrom, "filterId">,
  options?: FilterValuesOptions & { typedValues?: boolean },
): FilterValues;
export function useFilterValues(
  workspaceId: string,
  filter: DashboardDataFilter,
  from: Omit<FilterValuesFrom, "filterId">,
  options?: FilterValuesOptions & { typedValues?: boolean },
): FilterValues {
  const t = useT("data.dashboard");
  const tValues = useT("data.filterValues");
  const locale = useLocale();
  const timeZone = useViewerTimeZone();
  const mapping = filter.mappings[0];
  const mappingKey = JSON.stringify(mapping ?? null);
  const fromKey = JSON.stringify(from ?? null);
  const readable =
    (options?.enabled ?? true) &&
    mapping !== undefined &&
    filter.mode === "values";
  const chosenKey = JSON.stringify(options?.chosen ?? []);

  const [search, setSearchText] = useState("");
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(readable);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState<Failure | null>(null);
  /** Every value seen on a page or looked up: its label ("" for none). */
  const [seen, setSeen] = useState<Record<string, string>>({});
  /** Looked-up values not found: missing, or unknown (failed, bound). */
  const [looked, setLooked] = useState<Record<string, "missing" | "unknown">>(
    {},
  );
  /** A read was refused (403): no lookup can succeed. */
  const [forbidden, setForbidden] = useState(false);
  /** The first answer (or failure) is in: lookups may start. */
  const [started, setStarted] = useState(false);
  const [revision, setRevision] = useState(0);
  /** The newest read's number; any other read's answer is dropped. */
  const latest = useRef(0);

  // Everything a read depends on, as of the last render.
  const current = useRef({ workspaceId, mapping, from, filterId: filter.id });
  useEffect(() => {
    current.current = { workspaceId, mapping, from, filterId: filter.id };
  });

  const remember = useCallback(
    (values: unknown[], names: string[] | undefined) => {
      setSeen((known) => {
        const next = { ...known };
        values.forEach((value, index) => {
          const key = filterValueKey(value);
          // A table field's values are their own labels.
          const { mapping } = current.current;
          const name =
            mapping && hasValueLabels(mapping) ? (names?.[index] ?? "") : "";
          if (name || !(key in next)) next[key] = name;
        });
        return next;
      });
    },
    [],
  );

  // A new mapping is another list: what was seen starts afresh.
  useEffect(() => {
    setSeen({});
    setLooked({});
    setStarted(false);
  }, [mappingKey]);

  const read = useCallback((text: string, offset: number) => {
    const { workspaceId, mapping, from, filterId } = current.current;
    if (!mapping) return Promise.reject(new Error("no mapping"));
    return loadDimensionValues(workspaceId, mapping, text, offset, {
      ...from,
      filterId,
    });
  }, []);

  // A search (and the first read): debounced, replaces the list.
  useEffect(() => {
    const id = ++latest.current;
    setLoadingMore(false);
    if (!readable) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setFailed(null);
    const timer = setTimeout(() => {
      read(search, 0).then(
        (answer) => {
          if (id !== latest.current) return;
          setPage({
            values: answer.values,
            labels: answer.labels ?? [],
            total: answer.total,
          });
          remember(answer.values, answer.labels);
          setLoading(false);
          setStarted(true);
        },
        (error: unknown) => {
          if (id !== latest.current) return;
          const failing = failure("search", error);
          setFailed(failing);
          if (failing.forbidden) setForbidden(true);
          setLoading(false);
          setStarted(true);
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      // Unmounted or read again: whatever is in flight is stale.
      latest.current++;
    };
  }, [
    readable,
    workspaceId,
    mappingKey,
    fromKey,
    filter.id,
    search,
    revision,
    read,
    remember,
  ]);

  // The chosen values no page showed: looked up by their text, four at a
  // time, once the first page is in (most are on it).
  const knownRef = useRef({ seen, looked });
  useEffect(() => {
    knownRef.current = { seen, looked };
  });
  /**
   * One value, exactly: the pages of its matches until found or ended,
   * or until `alive` says the lookup is no longer wanted.
   */
  const findValue = useCallback(
    async (
      key: string,
      alive: () => boolean,
    ): Promise<
      | { key: string; found: true; label: string }
      | { key: string; found: false; status: "missing" | "unknown" }
    > => {
      const text = String(filterValueOfKey(key));
      for (let at = 0; at < LOOKUP_PAGES && alive(); at++) {
        const answer = await read(text, at * FILTER_VALUES_PAGE);
        const index = answer.values.findIndex(
          (candidate) => filterValueKey(candidate) === key,
        );
        if (index >= 0)
          return { key, found: true, label: answer.labels?.[index] ?? "" };
        if (
          answer.values.length === 0 ||
          answer.offset + answer.values.length >= answer.total
        )
          return { key, found: false, status: "missing" };
      }
      return { key, found: false, status: "unknown" };
    },
    [read],
  );
  useEffect(() => {
    if (!readable || !started || forbidden) return;
    const { seen: known, looked: tried } = knownRef.current;
    const wanted = (JSON.parse(chosenKey) as string[])
      .filter((key) => key !== "null" && !(key in known) && !(key in tried))
      .slice(0, Math.max(0, LOOKUP_VALUES - Object.keys(tried).length));
    if (wanted.length === 0) return;
    let alive = true;
    const living = () => alive;
    const lookUp = async () => {
      for (let at = 0; at < wanted.length && alive; at += LOOKUPS_AT_ONCE) {
        const batch = wanted.slice(at, at + LOOKUPS_AT_ONCE);
        const results = await Promise.allSettled(
          batch.map((key) => findValue(key, living)),
        );
        if (!alive) return;
        const found: Record<string, string> = {};
        const notFound: Record<string, "missing" | "unknown"> = {};
        results.forEach((result, index) => {
          // A failed lookup leaves the value unknown, as it reads.
          if (result.status !== "fulfilled")
            notFound[batch[index]!] = "unknown";
          else if (result.value.found)
            found[result.value.key] = result.value.label;
          else notFound[result.value.key] = result.value.status;
        });
        setSeen((before) => ({ ...before, ...found }));
        setLooked((before) => ({ ...before, ...notFound }));
      }
    };
    void lookUp();
    return () => {
      alive = false;
    };
  }, [readable, started, forbidden, chosenKey, findValue]);

  const shownCount = page?.values.length ?? 0;
  const total = page?.total ?? 0;
  const hasMore = page !== null && shownCount < total;

  const loadMore = useCallback(() => {
    if (
      !readable ||
      loading ||
      loadingMore ||
      !page ||
      page.values.length >= page.total
    )
      return;
    const id = ++latest.current;
    const offset = page.values.length;
    setLoadingMore(true);
    setFailed(null);
    read(search, offset).then(
      (answer) => {
        if (id !== latest.current) return;
        setPage((before) => {
          if (!before) return before;
          // A value already listed (the data changed between pages) is
          // not listed twice.
          const listed = new Set(before.values.map(filterValueKey));
          const values = [...before.values];
          const names = [...before.labels];
          answer.values.forEach((value, index) => {
            if (listed.has(filterValueKey(value))) return;
            values.push(value);
            names.push(answer.labels?.[index]);
          });
          return { values, labels: names, total: answer.total };
        });
        remember(answer.values, answer.labels);
        setLoadingMore(false);
      },
      (error: unknown) => {
        if (id !== latest.current) return;
        const failing = failure("page", error);
        setFailed(failing);
        if (failing.forbidden) setForbidden(true);
        setLoadingMore(false);
      },
    );
  }, [readable, loading, loadingMore, page, read, search, remember]);

  const canRetry = failed !== null && !failed.forbidden;
  const retry = useCallback(() => {
    if (!failed || failed.forbidden) return;
    if (failed.what === "page") loadMore();
    else setRevision((value) => value + 1);
  }, [failed, loadMore]);

  const setSearch = useCallback((text: string) => setSearchText(text), []);

  /** A value as it reads: unmatched, true or false, a date in the locale. */
  const display = useCallback(
    (value: unknown): string =>
      value === null
        ? t("unmatched")
        : typeof value === "boolean"
          ? t(value ? "yes" : "no")
          : filterValueText(filter, value, locale, timeZone),
    [t, filter, locale, timeZone],
  );

  const shown = useMemo(
    () =>
      (page?.values ?? []).map((value, index) => ({
        value: filterValueKey(value),
        label: page?.labels[index] || display(value),
      })),
    [page, display],
  );

  const typedValues = options?.typedValues ?? false;
  const labelOf = useCallback(
    (key: string): string | null => {
      if (seen[key]) return seen[key];
      if (!(key in seen) && looked[key] === "missing" && !typedValues)
        return null;
      try {
        return display(filterValueOfKey(key));
      } catch {
        return key;
      }
    },
    [seen, looked, typedValues, display],
  );

  const inData = useCallback(
    (key: string): boolean | null =>
      key === "null" || key in seen
        ? true
        : looked[key] === "missing"
          ? false
          : null,
    [seen, looked],
  );

  const typed = useCallback(
    (text: string): ComboboxOption | null => {
      if (text.trim() === "") return null;
      try {
        const value = enteredValue(filter.type, text, false);
        return { value: filterValueKey(value), label: display(value) };
      } catch {
        return null;
      }
    },
    [filter.type, display],
  );

  return {
    options: readable ? shown : [],
    total,
    search,
    setSearch,
    loading: readable && loading,
    loadingMore: readable && loadingMore,
    error: failed
      ? failed.forbidden
        ? tValues("forbidden")
        : t("choicesFailed")
      : null,
    canRetry,
    hasMore,
    loadMore,
    retry,
    labelOf,
    inData,
    ...(typedValues ? { typed } : {}),
  };
}
