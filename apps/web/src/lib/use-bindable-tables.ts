import type { ProjectFilterQuery } from "@netrics/contracts";
import { tableRefKey } from "@netrics/domain";
import type { DataSource } from "./data-api";
import {
  bindableTables,
  widgetTableRef,
  type BindableTable,
} from "./studio-tables";

/** The table refs a dashboard draft's widgets bind, by `tableRefKey`. */
export function boundTableRefs(
  slides: readonly { widgets: readonly unknown[] }[],
): Set<string> {
  const refs = new Set<string>();
  // A measure widget's table, and a rows widget's source (#948 review).
  for (const widget of slides.flatMap((slide) => slide.widgets)) {
    const table = widgetTableRef(widget);
    if (table) refs.add(tableRefKey(table.ref));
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
