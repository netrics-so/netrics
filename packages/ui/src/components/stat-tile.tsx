import type { ComponentProps, ReactNode } from "react";

import { cn } from "#lib/cn";

import { Truncate } from "./truncate";

export type StatTileProps = Omit<ComponentProps<"dl">, "children"> & {
  label: string;
  /** Already formatted for the locale. */
  value: string;
  /** Context for the value, such as the period. */
  description?: string;
  /** A change against before, such as a StatusChip or "+12%". */
  trend?: ReactNode;
};

/** One figure with its label, as in the summary row of a page. */
export function StatTile({
  label,
  value,
  description,
  trend,
  className,
  ...props
}: StatTileProps) {
  return (
    <dl
      data-slot="stat-tile"
      className={cn(
        "m-0 flex min-w-0 flex-col rounded-card bg-background px-[18px] py-4",
        className,
      )}
      {...props}
    >
      <dt className="text-[13px] break-words text-ink-muted">{label}</dt>
      <dd className="m-0 mt-1.5 min-w-0 text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink tabular-nums">
        <Truncate>{value}</Truncate>
      </dd>
      {description || trend ? (
        <dd className="m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
          {trend}
          {description ? <span>{description}</span> : null}
        </dd>
      ) : null}
    </dl>
  );
}
