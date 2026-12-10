"use client";

import { Truncate } from "@netrics/ui/components/truncate";

/**
 * A table's primary cell where the second line is essential (a dataset's
 * state and retention, an observation's breakdown): the name on one line,
 * cut with its whole text as title, and the line under it wrapping at any
 * width, so on phones nothing of it is only in a tooltip. Otherwise
 * DataTableName's look (font, sizes, ink).
 */
export function NameWithLine({
  id,
  title,
  line,
}: {
  /** For a control in the row that this cell describes. */
  id?: string;
  title: string;
  line?: string;
}) {
  return (
    <span id={id} className="flex w-0 min-w-0 flex-1 flex-col">
      <Truncate className="leading-5 font-medium text-ink">{title}</Truncate>
      {line ? (
        <span className="text-[13px] leading-4 [overflow-wrap:anywhere] whitespace-normal text-ink-muted">
          {line}
        </span>
      ) : null}
    </span>
  );
}
