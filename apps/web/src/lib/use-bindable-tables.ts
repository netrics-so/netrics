"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ProjectFilterQuery } from "@netrics/contracts";
import { tableRefKey } from "@netrics/domain";
import { getDataSources, type DataSource } from "./data-api";
import { bindableTables, type BindableTable } from "./studio-tables";

/** The table refs a dashboard draft's widgets bind, by `tableRefKey`. */
export function boundTableRefs(
  slides: readonly { widgets: readonly unknown[] }[],
): Set<string> {
  const refs = new Set<string>();
  for (const widget of slides.flatMap((slide) => slide.widgets)) {
    const binding = (widget as { binding?: unknown }).binding;
    if (binding && typeof binding === "object" && "table" in binding) {
      const table = (binding as { table: unknown }).table;
      if (
        table &&
        typeof table === "object" &&
        typeof (table as { ref?: unknown }).ref === "string"
      )
        refs.add(tableRefKey((table as { ref: string }).ref));
    }
  }
  return refs;
}

/** The refs of `keep` that `tables` does not list. */
export function missingTableRefs(
  tables: readonly Pick<BindableTable, "id">[],
  keep: ReadonlySet<string>,
): string[] {
  const listed = new Set(tables.map((table) => tableRefKey(table.id)));
  return [...keep].filter((ref) => !listed.has(ref));
}

/**
 * The tables a picker offers (#947): those in the picker scope, read first
 * and alone, and only when a table the draft binds (`keep`) is not among
 * them, the whole workspace's, of which the missing ones are added, as the
 * data editors add their `missingSources`.
 */
export async function loadBindableTables(
  load: (query?: ProjectFilterQuery) => Promise<DataSource[]>,
  query: ProjectFilterQuery | null,
  keep: ReadonlySet<string>,
): Promise<{ tables: BindableTable[]; complete: boolean }> {
  const scoped = bindableTables(await load(query ?? undefined));
  if (!query) return { tables: scoped, complete: true };
  const missing = new Set(missingTableRefs(scoped, keep));
  if (!missing.size) return { tables: scoped, complete: false };
  const all = bindableTables(await load());
  return {
    tables: [
      ...scoped,
      ...all.filter((table) => missing.has(tableRefKey(table.id))),
    ],
    complete: false,
  };
}

/**
 * Tables for the Studio's widget source picker (#947), narrowed to the
 * picker scope like published models, keeping the tables in `keep`. Listing
 * them needs `data:preview`, which every role that edits dashboards has;
 * a failure leaves the picker with models alone.
 */
export function useBindableTables(
  workspaceId: string,
  scope?: { query: ProjectFilterQuery; keep: ReadonlySet<string> },
) {
  const [loaded, setLoaded] = useState<{
    tables: BindableTable[];
    complete: boolean;
  }>({ tables: [], complete: true });
  const [error, setError] = useState(false),
    [revision, setRevision] = useState(0);
  const queryKey = scope ? JSON.stringify(scope.query) : "";
  // What the draft binds, read when the catalogue loads; a table bound
  // later from the list is in it already.
  const keep = scope?.keep;
  const keepRef = useRef(keep);
  keepRef.current = keep;
  const load = useCallback(
    (query?: ProjectFilterQuery) =>
      getDataSources(workspaceId, undefined, query),
    [workspaceId],
  );
  useEffect(() => {
    let alive = true;
    setError(false);
    const query = queryKey
      ? (JSON.parse(queryKey) as ProjectFilterQuery)
      : null;
    loadBindableTables(
      load,
      query && Object.keys(query).length ? query : null,
      keepRef.current ?? new Set(),
    )
      .then((result) => {
        if (alive) setLoaded(result);
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, [load, queryKey, revision]);
  const retry = useCallback(() => setRevision((value) => value + 1), []);
  const tables = useMemo(() => loaded.tables, [loaded]);
  return { tables, error, retry };
}
