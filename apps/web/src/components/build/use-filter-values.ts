"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { DashboardDataFilter } from "@netrics/domain";
import type { ComboboxOption } from "@netrics/ui/components/combobox";

import {
  filterValueText,
  hasValueLabels,
} from "@/components/studio/shared-filters";
import {
  loadDimensionValues,
  type FilterValuesFrom,
} from "@/lib/dashboard-data-api";
import { enteredValue } from "@/lib/data-editing";
import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

/*
 * One shared filter's values for the extended Combobox (spec "Shared
 * Build pieces"): the server searches them in pages of 100, as the
 * Studio's filter input does (components/studio/shared-filters.tsx, which
 * keeps its own loading until stage 5).
 *
 * - A search is read 150 ms after the last keystroke; a page ("Show 100
 *   more") at once, appended.
 * - Every read is numbered; an answer that is not the newest read's (an
 *   older search, a page asked for before a new search) is dropped, so a
 *   slow answer never replaces a newer one. A pending search's timer is
 *   cleared by the next keystroke, so only the last one is sent.
 * - While a new search is read, the last answer's options stay (the list
 *   does not collapse under the keyboard); `loading` says it is reading.
 * - Labels (a model dimension's display names) are kept from every page
 *   seen, so a chosen value keeps its name after a search that no longer
 *   lists it.
 *
 * An option's value is the raw value as JSON (`filterValueKey`), so
 * strings, numbers, booleans and null (unmatched) are told apart; read it
 * back with `filterValueOfKey`.
 */

export const FILTER_VALUES_PAGE = 100;
const DEBOUNCE_MS = 150;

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
  loading: boolean;
  /** Why the last read failed, as a sentence; null when it did not. */
  error: string | null;
  hasMore: boolean;
  loadMore(): void;
  retry(): void;
  /** A chosen value's label, from every page seen. */
  labelOf(value: string): string;
  /** The typed text as an option (`enteredValue`); null when it is none. */
  typed(search: string): ComboboxOption | null;
};

type Page = {
  values: unknown[];
  labels: (string | undefined)[];
  total: number;
};

export function useFilterValues(
  workspaceId: string,
  filter: DashboardDataFilter,
  from: Omit<FilterValuesFrom, "filterId">,
  options?: { enabled?: boolean },
): FilterValues {
  const t = useT("data.dashboard");
  const locale = useLocale();
  const timeZone = useViewerTimeZone();
  const mapping = filter.mappings[0];
  const mappingKey = JSON.stringify(mapping ?? null);
  const fromKey = JSON.stringify(from ?? null);
  const readable =
    (options?.enabled ?? true) &&
    mapping !== undefined &&
    filter.mode === "values";

  const [search, setSearchText] = useState("");
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(readable);
  /** What failed: the search (read again) or a page (asked again). */
  const [failed, setFailed] = useState<"search" | "page" | null>(null);
  const [labels, setLabels] = useState<Record<string, string>>({});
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
      if (!names || !mapping || !hasValueLabels(mapping)) return;
      setLabels((known) => {
        const next = { ...known };
        values.forEach((value, index) => {
          if (names[index]) next[filterValueKey(value)] = names[index];
        });
        return next;
      });
    },
    // By the mapping's content: callers may rebuild the filter.
    [mappingKey],
  );

  // A new mapping is another list: its labels start afresh.
  useEffect(() => setLabels({}), [mappingKey]);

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
        },
        () => {
          if (id !== latest.current) return;
          setFailed("search");
          setLoading(false);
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

  const shownCount = page?.values.length ?? 0;
  const total = page?.total ?? 0;
  const hasMore = page !== null && shownCount < total;

  const loadMore = useCallback(() => {
    if (!readable || loading || !page || page.values.length >= page.total)
      return;
    const id = ++latest.current;
    const offset = page.values.length;
    setLoading(true);
    setFailed(null);
    read(search, offset).then(
      (answer) => {
        if (id !== latest.current) return;
        setPage((before) => {
          if (!before) return before;
          // A value already listed (the data changed between pages) is
          // not listed twice.
          const seen = new Set(before.values.map(filterValueKey));
          const values = [...before.values];
          const names = [...before.labels];
          answer.values.forEach((value, index) => {
            if (seen.has(filterValueKey(value))) return;
            values.push(value);
            names.push(answer.labels?.[index]);
          });
          return { values, labels: names, total: answer.total };
        });
        remember(answer.values, answer.labels);
        setLoading(false);
      },
      () => {
        if (id !== latest.current) return;
        setFailed("page");
        setLoading(false);
      },
    );
  }, [readable, loading, page, read, search, remember]);

  const retry = useCallback(() => {
    if (failed === "page") loadMore();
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

  const labelOf = useCallback(
    (key: string): string => {
      if (labels[key]) return labels[key];
      try {
        return display(filterValueOfKey(key));
      } catch {
        return key;
      }
    },
    [labels, display],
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
    error: failed ? t("choicesFailed") : null,
    hasMore,
    loadMore,
    retry,
    labelOf,
    typed,
  };
}
