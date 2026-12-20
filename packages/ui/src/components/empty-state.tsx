import type { ComponentProps, ReactNode } from "react";

import { cn } from "#lib/cn";

import { Icon, type IconName } from "./icon";

export type EmptyStateProps = Omit<ComponentProps<"div">, "title"> & {
  icon: IconName;
  title: string;
  description?: string;
  /**
   * What to do about it: one Button, or two side by side; actions that
   * do not fit on one line wrap, centred.
   */
  action?: ReactNode;
};

/** A list or page with nothing in it yet, and the way to fill it. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center rounded-card bg-background px-3 py-6 text-center",
        className,
      )}
      {...props}
    >
      <span className="mb-3 grid size-11 place-items-center rounded-control bg-surface text-ink-muted ring-1 ring-line-soft">
        <Icon name={icon} size={20} />
      </span>
      <p className="m-0 font-semibold break-words text-ink">{title}</p>
      {description ? (
        <p className="m-0 mt-0.5 max-w-sm text-[13px] break-words text-ink-muted">
          {description}
        </p>
      ) : null}
      {action ? (
        // Two actions that do not fit side by side (a phone, German)
        // wrap, centred, instead of leaving the box.
        <div className="mt-3 flex max-w-full flex-wrap justify-center gap-2">
          {action}
        </div>
      ) : null}
    </div>
  );
}
