"use client";

import { focusables } from "@netrics/ui/lib/focusable";
import { useEffect, useRef, useState, type RefObject } from "react";

/*
 * A metric binding's filter rows as one ordered list, shared with the
 * Goals flyout: each row has an id of its own, so it keeps its
 * place, its number and the focus when its dimension or value changes; a
 * filter that appears from elsewhere (a draft loaded anew) joins at
 * the end; one that goes from elsewhere leaves. A row remembers the
 * filter it held before its dimension changed: when Undo brings that
 * filter back and the row's own is gone, the row shows it again, in its
 * place, instead of an empty row and the filter at the end. Add puts the focus on the
 * new row's first control; Remove on the next row's, else the previous
 * row's, else on the Add control (spec "Consistency rules").
 *
 * The values live where the caller keeps them (a widget's or a goal's
 * dimensions); this hook keeps only the order, the rows that wait for a
 * value and where the focus goes. The caller sends its own patch beside
 * `changed`, `removed` and `added`.
 */

/**
 * A row: its own id, its dimension, whether it waits for a value, and the
 * dimension of the filter it held before its dimension changed (`was`).
 */
type Line = { id: string; dimension: string; pending: boolean; was?: string };

export type FilterRow = { id: string; dimension: string; value: string | null };

export type FilterRows = {
  /** The rows in their order. */
  rows: FilterRow[];
  /** The dimensions a row may still take (offered, not filtered yet). */
  free: string[];
  /** A row's dimension or value changed: it keeps its place and id. */
  changed(
    row: FilterRow,
    next: { dimension: string; value: string | null },
  ): void;
  /** A row was removed: the focus goes to the next, previous or Add. */
  removed(row: FilterRow): void;
  /** Adds a row for the first free dimension (focused); null when none. */
  added(): string | null;
  /** Drops the rows that wait for a value (the metric changed). */
  dropPending(): void;
  /** A row's element (its first focusable control takes the focus). */
  rowRef(id: string): (element: HTMLElement | null) => void;
  /** The element around the Add control. */
  addRef: RefObject<HTMLDivElement | null>;
};

export function useFilterRows({
  dimensions,
  offered = dimensions,
  valueOf,
}: {
  /** The dimensions a row may show, in the order filters join. */
  dimensions: readonly string[];
  /** Those a new or changed row may take (default: `dimensions`). */
  offered?: readonly string[];
  /** A dimension's value as the caller keeps it, or null. */
  valueOf: (dimension: string) => string | null;
}): FilterRows {
  // Rows added here count up; rows of filters set elsewhere are named by
  // their dimension, the same on every render until they are kept.
  const next = useRef(0);
  const [lines, setLines] = useState<Line[]>(() =>
    dimensions
      .filter((dimension) => valueOf(dimension) !== null)
      .map((dimension) => ({
        id: `d:${dimension}`,
        dimension,
        pending: false,
      })),
  );
  // A row whose own filter is gone while the one it held before is back
  // (Undo of its dimension change) shows that one again.
  function restored(line: Line): Line {
    if (line.was === undefined || line.was === line.dimension) return line;
    const own = valueOf(line.dimension) !== null;
    const before = valueOf(line.was) !== null;
    if (own || !before || !dimensions.includes(line.was)) return line;
    if (lines.some((other) => other !== line && other.dimension === line.was))
      return line;
    return { id: line.id, dimension: line.was, pending: false };
  }
  // The rows as they stand: the kept lines whose filter is still there
  // (or which wait for a value), then filters set from elsewhere.
  const seen = new Set<string>();
  const kept = lines.map(restored).filter((line) => {
    const keep =
      dimensions.includes(line.dimension) &&
      !seen.has(line.dimension) &&
      (line.pending || valueOf(line.dimension) !== null);
    if (keep) seen.add(line.dimension);
    return keep;
  });
  const taken = new Set(kept.map((line) => line.id));
  const joined = dimensions
    .filter((dimension) => !seen.has(dimension) && valueOf(dimension) !== null)
    .map((dimension) => {
      let id = `d:${dimension}`;
      for (let n = 2; taken.has(id); n++) id = `d:${dimension}:${n}`;
      taken.add(id);
      return { id, dimension, pending: false };
    });
  const current: Line[] = [...kept, ...joined];
  const rows: FilterRow[] = current.map((line) => ({
    id: line.id,
    dimension: line.dimension,
    value: valueOf(line.dimension),
  }));
  const used = new Set(rows.map((row) => row.dimension));
  const free = offered.filter((dimension) => !used.has(dimension));

  // Where the focus goes after Add or Remove: a row's first control, or
  // the Add control (null).
  const [focus, setFocus] = useState<{ row: string | null } | null>(null);
  const rowElements = useRef(new Map<string, HTMLElement>());
  const addRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus) return;
    setFocus(null);
    const root =
      focus.row === null ? addRef.current : rowElements.current.get(focus.row);
    focusables(root ?? null)[0]?.focus();
  }, [focus]);

  return {
    rows,
    free,
    changed(row, nextRow) {
      setLines(
        current.map((line) =>
          line.id === row.id
            ? {
                id: line.id,
                dimension: nextRow.dimension,
                pending: nextRow.value === null,
                // The filter it held, for Undo to bring back in this row.
                ...(nextRow.dimension !== row.dimension && row.value !== null
                  ? { was: row.dimension }
                  : line.was !== undefined
                    ? { was: line.was }
                    : {}),
              }
            : line,
        ),
      );
    },
    removed(row) {
      const index = rows.findIndex((entry) => entry.id === row.id);
      const after = rows[index + 1] ?? rows[index - 1] ?? null;
      setLines(current.filter((line) => line.id !== row.id));
      setFocus({ row: after?.id ?? null });
    },
    added() {
      const dimension = free[0];
      if (!dimension) return null;
      const line = { id: `n${next.current++}`, dimension, pending: true };
      setLines([...current, line]);
      setFocus({ row: line.id });
      return dimension;
    },
    dropPending() {
      setLines(current.filter((line) => !line.pending));
    },
    rowRef: (id) => (element) => {
      if (element) rowElements.current.set(id, element);
      else rowElements.current.delete(id);
    },
    addRef,
  };
}
