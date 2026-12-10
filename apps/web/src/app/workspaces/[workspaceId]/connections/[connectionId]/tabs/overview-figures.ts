/**
 * The Overview's Rows tile: the rows the source's datasets hold, where
 * the member may see datasets and their counts are known; else what the
 * newest successful run wrote (a failed run writes nothing and would read
 * 0, a running one has not finished), or none before a run succeeded.
 * Runs come newest first; a run that "continued" after a provider limit
 * succeeded.
 */
export function rowsFigure(
  datasets: readonly { rowCount: number | null }[],
  runs: readonly { status: string; observationsWritten: number }[],
):
  | { kind: "datasets"; total: number; datasets: number }
  | { kind: "lastRun"; written: number | null } {
  const counted = datasets.filter((dataset) => dataset.rowCount !== null);
  if (counted.length > 0)
    return {
      kind: "datasets",
      total: counted.reduce((sum, dataset) => sum + (dataset.rowCount ?? 0), 0),
      datasets: counted.length,
    };
  const last = runs.find(
    (run) => run.status === "succeeded" || run.status === "continued",
  );
  return { kind: "lastRun", written: last ? last.observationsWritten : null };
}
