"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ProjectFilterQuery } from "@netrics/contracts";
import { tableRefKey } from "@netrics/domain";
import { getDataSources } from "./data-api";
import { bindableTables, type BindableTable } from "./studio-tables";

/**
 * The tables a picker offers (#947): those in the picker scope, plus the
 * ones `keep` names (bound already, by `tableRefKey`), as models are kept.
 */
export function pickableTables(
  all: readonly BindableTable[],
  inScope: ReadonlySet<string> | null,
  keep: ReadonlySet<string>,
): BindableTable[] {
  if (!inScope) return [...all];
  return all.filter(
    (table) =>
      inScope.has(tableRefKey(table.id)) || keep.has(tableRefKey(table.id)),
  );
}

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
    all: BindableTable[];
    inScope: ReadonlySet<string> | null;
  }>({ all: [], inScope: null });
  const [error, setError] = useState(false),
    [revision, setRevision] = useState(0);
  const queryKey = scope ? JSON.stringify(scope.query) : "";
  useEffect(() => {
    let alive = true;
    setError(false);
    const query = queryKey
      ? (JSON.parse(queryKey) as ProjectFilterQuery)
      : null;
    const scoped = query && Object.keys(query).length ? query : null;
    Promise.all([
      getDataSources(workspaceId),
      scoped ? getDataSources(workspaceId, undefined, scoped) : null,
    ])
      .then(([all, inScope]) => {
        if (alive)
          setLoaded({
            all: bindableTables(all),
            inScope: inScope
              ? new Set(inScope.map((source) => tableRefKey(source.id)))
              : null,
          });
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, [workspaceId, queryKey, revision]);
  const retry = useCallback(() => setRevision((value) => value + 1), []);
  const keep = scope?.keep;
  const tables = useMemo(
    () => pickableTables(loaded.all, loaded.inScope, keep ?? new Set()),
    [loaded, keep],
  );
  return { tables, error, retry };
}
