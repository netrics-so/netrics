/**
 * Consecutive entries with one group (or none), in their order: how
 * Select and Combobox list options under their group's label. Two runs
 * of the same group apart from each other stay apart.
 */
export function groupRuns<T extends { group?: string | undefined }>(
  entries: readonly T[],
): { group: string | undefined; entries: T[] }[] {
  const runs: { group: string | undefined; entries: T[] }[] = [];
  for (const entry of entries) {
    const last = runs.at(-1);
    if (last && last.group === entry.group) last.entries.push(entry);
    else runs.push({ group: entry.group, entries: [entry] });
  }
  return runs;
}
