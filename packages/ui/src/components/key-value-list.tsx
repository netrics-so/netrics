import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

export type KeyValueItem = {
  /** Stable key for the row. */
  id: string;
  term: string;
  /** Already formatted for the locale. */
  value: ReactNode;
  /** A line under the value saying where it comes from or what it means. */
  description?: string;
};

export type KeyValueListProps = {
  items: KeyValueItem[];
  /** Two columns of rows from the compact breakpoint (900 px) up. */
  columns?: 1 | 2;
  /** Layout only, never the look. */
  className?: string;
} & NativeAttributes;

/*
 * Facts about one thing (an account, a connection): a <dl> of rows, each
 * a <div> with its <dt> and <dd>, divided by hairlines (mockup ".kv").
 * Below the phone breakpoint the term sits over its value; from there up
 * the two share each row, the term in a column of 40 % up to 14 rem, so
 * terms and values line up from row to row and stay close on a wide
 * card. Values wrap anywhere rather than widen the page (an ID or token
 * without spaces).
 */
export function KeyValueList({
  items,
  columns = 1,
  className,
  ...native
}: KeyValueListProps) {
  return (
    <dl
      {...native}
      data-slot="key-value-list"
      className={cn(
        // Every row is padded alike; the list cancels the padding of its
        // first and last rows at its own edges, so the end is the same
        // whichever cell of a two-column last row is taller.
        "-my-2.5 grid min-w-0 grid-cols-1",
        columns === 2 && "compact:grid-cols-2 compact:gap-x-8",
        className,
      )}
    >
      {items.map((item) => (
        <div
          key={item.id}
          data-slot="key-value-row"
          className={cn(
            "grid min-w-0 grid-cols-1 gap-x-4 gap-y-0.5 border-t border-line-soft py-2.5 first:border-t-0",
            "phone:grid-cols-[minmax(0,min(14rem,40%))_minmax(0,1fr)]",
            columns === 2 && "compact:nth-2:border-t-0",
          )}
        >
          <dt className="min-w-0 text-[13px] leading-5 break-words hyphens-auto text-ink-muted">
            {item.term}
          </dt>
          <dd className="m-0 min-w-0 text-sm leading-5 break-words text-ink tabular-nums">
            {item.value}
            {item.description ? (
              <p className="m-0 mt-0.5 text-xs leading-4 break-words hyphens-auto text-ink-muted">
                {item.description}
              </p>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
