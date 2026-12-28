"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";

import { apiErrorMessage } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * One way to load a list the Studio offers (#1470): the published models,
 * the tables, a metric's apps, its currencies and a dimension's values.
 * Each list is read once per key for the session (the Studio's editor
 * provides the cache; without it, each caller keeps its own), so a list
 * read for one widget is not read again for the next. A failed read stays
 * failed until its retry; the control that offers the list says so with
 * its `loadError` (`useListLoadError`).
 */

export type OptionListStatus = "loading" | "ready" | "failed";

/** A list and how its read stands. */
export type OptionList<T> = {
  /** What was read; while a retry reads it again, the last answer. */
  options: T[];
  status: OptionListStatus;
  /** Why the read failed (the API's words), or null. */
  error: string | null;
  /** Reads the list again (after a failure, or a change elsewhere). */
  retry(): void;
};

/**
 * What a control needs to say that its list failed: its status, its retry
 * and, for a list read through the API, the reason it gave.
 */
export type ListState = Pick<OptionList<unknown>, "status" | "retry"> & {
  error?: string | null;
};

type Entry = {
  status: OptionListStatus;
  options: unknown[];
  error: string | null;
  /** The running read's, so an answer it no longer owns is dropped. */
  controller: AbortController | null;
};

type Load = (signal: AbortSignal) => Promise<unknown[]>;

/** The session's lists by key, and who watches each. */
export class OptionListStore {
  private readonly entries = new Map<string, Entry>();
  private readonly watchers = new Map<string, Set<() => void>>();

  get(key: string): Entry | undefined {
    return this.entries.get(key);
  }

  subscribe(key: string, watcher: () => void): () => void {
    const set = this.watchers.get(key) ?? new Set();
    set.add(watcher);
    this.watchers.set(key, set);
    return () => {
      set.delete(watcher);
      if (set.size > 0) return;
      this.watchers.delete(key);
      // Nobody waits for a running read any more: it is stopped and
      // forgotten (not a failure), so the next caller reads afresh.
      const entry = this.entries.get(key);
      if (entry?.status === "loading") {
        entry.controller?.abort();
        this.entries.delete(key);
      }
    };
  }

  /** Reads the list unless it is known or being read. */
  ensure(key: string, load: Load, words: (cause: unknown) => string): void {
    if (!this.entries.has(key)) this.read(key, load, words);
  }

  /** Reads the list (again); a read still running is stopped first. */
  read(key: string, load: Load, words: (cause: unknown) => string): void {
    const before = this.entries.get(key);
    before?.controller?.abort();
    const controller = new AbortController();
    this.set(key, {
      status: "loading",
      options: before?.options ?? [],
      error: null,
      controller,
    });
    const owns = () =>
      !controller.signal.aborted &&
      this.entries.get(key)?.controller === controller;
    load(controller.signal).then(
      (options) => {
        if (owns())
          this.set(key, {
            status: "ready",
            options,
            error: null,
            controller: null,
          });
      },
      (cause: unknown) => {
        if (owns())
          // The last good answer stays (a refresh that fails, such as the
          // models after Save as measure, keeps what the pickers offer).
          this.set(key, {
            status: "failed",
            options: before?.options ?? [],
            error: words(cause),
            controller: null,
          });
      },
    );
  }

  private set(key: string, entry: Entry): void {
    this.entries.set(key, entry);
    for (const watcher of this.watchers.get(key) ?? []) watcher();
  }
}

const OptionListContext = createContext<OptionListStore | null>(null);

/** The session's lists: one read per key for everything inside it. */
export function OptionListProvider({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  const [store] = useState(() => new OptionListStore());
  return createElement(OptionListContext, { value: store }, children);
}

const NOTHING: OptionList<never> = {
  options: [],
  status: "ready",
  error: null,
  retry: () => undefined,
};

/**
 * The list `key` names, read with `load` the first time the key is asked
 * for in the session; "" reads nothing (no list applies). The answer
 * belongs to its key: a slow answer for an earlier key never shows, a
 * caller that unmounts never hears its answer, and a read nobody waits
 * for is aborted without counting as a failure. `load` closes over what
 * the key names, so the key alone decides when to read.
 */
export function useOptionList<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T[]>,
): OptionList<T> {
  const shared = useContext(OptionListContext);
  const [own] = useState(() => (shared ? null : new OptionListStore()));
  const store = (shared ?? own)!;
  const locale = useLocale();
  const latest = useRef({ load, locale });
  useEffect(() => {
    latest.current = { load, locale };
  });
  const subscribe = useCallback(
    (watcher: () => void) =>
      key === "" ? () => undefined : store.subscribe(key, watcher),
    [store, key],
  );
  const read = () => (key === "" ? undefined : store.get(key));
  const entry = useSyncExternalStore(subscribe, read, read);
  const words = useCallback(
    (cause: unknown) => apiErrorMessage(cause, latest.current.locale),
    [],
  );
  useEffect(() => {
    if (key !== "")
      store.ensure(key, (signal) => latest.current.load(signal), words);
  }, [store, key, words]);
  const retry = useCallback(() => {
    if (key !== "")
      store.read(key, (signal) => latest.current.load(signal), words);
  }, [store, key, words]);
  return useMemo(
    () =>
      key === ""
        ? NOTHING
        : {
            options: (entry?.options ?? []) as T[],
            status: entry?.status ?? "loading",
            error: entry?.error ?? null,
            retry,
          },
    [key, entry, retry],
  );
}

/** What a list read from an event answers: its options, or that it failed. */
export type ListAnswer<T> = { options: T[]; failed: boolean };

/**
 * Reads lists from an event, in the same session cache as `useOptionList`
 * (a list read here is not read again for the field that shows it):
 * `peek` is the answer already there (undefined while none has come);
 * `read` the answer once its read settles, reading again a list whose
 * last read failed.
 */
export function useOptionListReader(): {
  peek<T>(key: string): ListAnswer<T> | undefined;
  read<T>(
    key: string,
    load: (signal: AbortSignal) => Promise<T[]>,
  ): Promise<ListAnswer<T>>;
} {
  const shared = useContext(OptionListContext);
  const [own] = useState(() => (shared ? null : new OptionListStore()));
  const store = (shared ?? own)!;
  const locale = useLocale();
  return useMemo(() => {
    const answer = <T>(key: string): ListAnswer<T> | undefined => {
      const entry = store.get(key);
      return !entry || entry.status === "loading"
        ? undefined
        : { options: entry.options as T[], failed: entry.status === "failed" };
    };
    return {
      peek: <T>(key: string) => {
        const known = answer<T>(key);
        return known && !known.failed ? known : undefined;
      },
      read: <T>(key: string, load: (signal: AbortSignal) => Promise<T[]>) =>
        new Promise<ListAnswer<T>>((resolve) => {
          const settled = () => {
            const known = answer<T>(key);
            if (known) resolve(known);
            return known !== undefined;
          };
          // Watched while it is read, so the read is not dropped as unwanted.
          const stop = store.subscribe(key, () => {
            if (settled()) stop();
          });
          const words = (cause: unknown) => apiErrorMessage(cause, locale);
          // A read that failed is tried again; one that answered is kept.
          if (store.get(key)?.status === "failed") store.read(key, load, words);
          else store.ensure(key, load, words);
          if (settled()) stop();
        }),
    };
  }, [store, locale]);
}

/** The lists `studio.lists` words, by their key there. */
export type ListName =
  | "models"
  | "tables"
  | "sources"
  | "goals"
  | "projects"
  | "screens"
  | "conversions"
  | "currencies"
  | "resources"
  | "values"
  | "versions";

/** A control's `loadError` (Select, Combobox), as the package takes it. */
export type ListLoadError = {
  label: string;
  retryLabel: string;
  onRetry: () => void;
};

/** Where a list's words are said: a resource noun, the place of the field. */
export type ListWordsAt = {
  /** A metric's resources by their noun ("apps"). */
  plural?: string | undefined;
  /**
   * Where the field is, when the same list's retry can be in sight twice
   * (a compare widget's Top and Bottom): "Try again: currencies (Top)".
   */
  place?: string | undefined;
};

/**
 * The words of a list that failed: what failed, with the reason the API
 * gave when there is one (as the field said before, the provider's or the
 * API's words), and its retry's name ("Try again: goals"), from the one
 * place (`studio.lists`).
 */
export function useListWords(): (
  name: ListName,
  at?: ListWordsAt,
  reason?: string | null,
) => { failed: string; retry: string } {
  const t = useT("studio.lists");
  return useCallback(
    (name, at = {}, reason = null) => {
      const plural = at.plural ?? "";
      const list = t(`${name}.name`, { plural });
      const failed = t(`${name}.failed`, { plural });
      return {
        failed: reason ? `${failed} ${reason}` : failed,
        retry: at.place
          ? t("retryIn", { list, place: at.place })
          : t("retry", { list }),
      };
    },
    [t],
  );
}

/**
 * A control's `loadError` for the lists it offers, or undefined while
 * none failed. Two lists in one control (a Source's models and tables)
 * are said together, and one retry reads each that failed. A list that
 * carries the API's reason (`error`) has it said after the sentence.
 */
export function useListLoadError(
  lists: Partial<Record<Exclude<ListName, "sources">, ListState>>,
  at?: ListWordsAt,
): ListLoadError | undefined {
  const words = useListWords();
  const failed = (Object.entries(lists) as [ListName, ListState][]).filter(
    ([, list]) => list?.status === "failed",
  );
  if (failed.length === 0) return undefined;
  const name: ListName =
    failed.length === 1
      ? failed[0]![0]
      : failed.every(([key]) => key === "models" || key === "tables")
        ? "sources"
        : failed[0]![0];
  const reasons = [
    ...new Set(failed.map(([, list]) => list.error).filter(Boolean)),
  ].join(" ");
  const said = words(name, at, reasons || null);
  return {
    label: said.failed,
    retryLabel: said.retry,
    onRetry: () => {
      for (const [, list] of failed) list.retry();
    },
  };
}

/**
 * A retry that sits beside its field (a Field's action): pressed with the
 * focus on it, it goes as the read starts again, and the focus would fall
 * to the page. `pressed` (its click handler's first call) notes that the
 * focus was on it; once nothing fails any more, the focus goes to
 * `target` (the field the retry belongs to), if it is still nowhere.
 */
export function useFocusAfterRetry(
  failing: boolean,
  target: () => HTMLElement | null,
): (button: HTMLElement) => void {
  const pressed = useRef(false);
  const latest = useRef(target);
  useEffect(() => {
    latest.current = target;
  });
  useEffect(() => {
    if (failing || !pressed.current) return;
    pressed.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) latest.current()?.focus();
  }, [failing]);
  return useCallback((button: HTMLElement) => {
    pressed.current = document.activeElement === button;
  }, []);
}
