"use client";
import type { DataTableHandle } from "@netrics/ui/components/data-table";
import { cn } from "@netrics/ui/lib/cn";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import type { OpenItem } from "./use-model-parts";

/**
 * The flyout of a tab's open measure or dimension, kept rendered while it
 * closes (so it can animate out and give the focus back). Each opening
 * gets its own `key`, so the form starts from the item again. `table` is
 * the list's handle (its DataTable's `ref`): `rowLink(id)` is the row's
 * own link, where the focus goes back to.
 */
export function useItemFlyout(
  item: OpenItem | null,
  kind: OpenItem["kind"],
): {
  open: boolean;
  shown: { item: OpenItem; key: number } | null;
  /** The control that opened it (a row, New …), for the focus on close. */
  opener: RefObject<HTMLElement | null>;
  table: RefObject<DataTableHandle | null>;
  rowLink: (id: string) => HTMLElement | null;
} {
  const opener = useRef<HTMLElement | null>(null);
  const table = useRef<DataTableHandle>(null);
  const open = item?.kind === kind ? item : null;
  const [shown, setShown] = useState<{ item: OpenItem; key: number } | null>(
    null,
  );
  if (open && shown?.item !== open)
    setShown({ item: open, key: (shown?.key ?? 0) + 1 });
  return {
    open: !!open,
    shown,
    opener,
    table,
    rowLink: (id) => table.current?.rowControl(id) ?? null,
  };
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
  onOpen: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      {...props}
      className={cn("w-full cursor-pointer text-start", className)}
      onClick={onOpen}
    >
      {children}
    </button>
  );
}
