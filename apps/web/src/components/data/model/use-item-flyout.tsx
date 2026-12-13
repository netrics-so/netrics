"use client";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { cn } from "@netrics/ui/lib/cn";
import type { OpenItem } from "./use-model-parts";

/**
 * The flyout of a tab's open measure or dimension, kept rendered while it
 * closes (so it can animate out and give the focus back). Each opening
 * gets its own `key`, so the form starts from the item again.
 */
export function useItemFlyout(
  item: OpenItem | null,
  kind: OpenItem["kind"],
): {
  open: boolean;
  shown: { item: OpenItem; key: number } | null;
  /** The control that opened it (a row, New …), for the focus on close. */
  opener: RefObject<HTMLElement | null>;
} {
  const opener = useRef<HTMLElement | null>(null);
  const open = item?.kind === kind ? item : null;
  const [shown, setShown] = useState<{ item: OpenItem; key: number } | null>(
    null,
  );
  if (open && shown?.item !== open)
    setShown({ item: open, key: (shown?.key ?? 0) + 1 });
  return { open: !!open, shown, opener };
}

/**
 * The row link of a measure or dimension list: a button over the row
 * that opens its flyout. It takes the props the table gives a row link
 * (its class, slot, description, and for the copy in a cut cell
 * tabIndex -1 and aria-hidden).
 */
export function RowButton({
  onOpen,
  children,
  className,
  ...props
}: {
  /** With the row's own link (not a cut cell's hidden copy). */
  onOpen: (row: HTMLElement | null) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      {...props}
      className={cn("w-full cursor-pointer text-start", className)}
      onClick={(event) =>
        onOpen(
          event.currentTarget
            .closest('[role="row"]')
            ?.querySelector<HTMLElement>('[data-slot="data-table-link"]') ??
            null,
        )
      }
    >
      {children}
    </button>
  );
}
