import { Children, isValidElement, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Skeleton } from "./skeleton";

export type CardGridColumnWidth = "xsmall" | "small" | "medium" | "large";

export type CardGridProps = {
  /** The list's accessible name ("Dashboards"). */
  label: string;
  /** The cards (MediaCard, CardLink): each is put in an `<li>`. */
  children: ReactNode;
  /**
   * The least width of a column: xsmall 9 rem (tiles in a layer: a
   * library of pictures to choose from), small 14 rem (default: the Build
   * area's rule, two columns on a tablet), medium 18 rem, large 22 rem.
   * As many equal columns as fit; one when even one does not.
   */
  minColumnWidth?: CardGridColumnWidth;
  /** Skeleton cards in place of the children, the list marked busy. */
  loading?: boolean;
  /** How many skeleton cards while loading (default 6). */
  loadingCards?: number;
  /** Shown in place of the list when there are no cards (an EmptyState). */
  empty?: ReactNode;
} & NativeAttributes;

/*
 * The columns come from the least width and the container's width alone:
 * no breakpoint and no fixed count (plan "Global Constraints"). min()
 * keeps one column from growing wider than a container narrower than the
 * least width (a 320 px phone). Whole literals, so Tailwind finds them.
 */
const COLUMNS: Record<CardGridColumnWidth, string> = {
  xsmall: "grid-cols-[repeat(auto-fill,minmax(min(9rem,100%),1fr))]",
  small: "grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))]",
  medium: "grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))]",
  large: "grid-cols-[repeat(auto-fill,minmax(min(22rem,100%),1fr))]",
};

/** A card's shape while loading: the picture, a title and a line. */
function SkeletonCard() {
  return (
    <li data-slot="card-grid-skeleton" className="flex min-w-0">
      <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-card bg-surface p-2 pb-4 ring-1 ring-line ring-inset">
        <Skeleton className="aspect-video h-auto rounded-small" />
        <div className="flex flex-col gap-2 px-2">
          <Skeleton className="h-4 w-3/5" />
          <Skeleton className="w-2/5" />
        </div>
      </div>
    </li>
  );
}

/**
 * A grid of cards: a `<ul>` named by `label`, each child in an `<li>`,
 * the cards of a row stretched to its height. Loading shows skeleton
 * cards in the same grid; no cards shows `empty` instead of the list.
 * Native attributes reach the list (or the empty box).
 */
export function CardGrid({
  label,
  children,
  minColumnWidth = "small",
  loading = false,
  loadingCards = 6,
  empty,
  ...native
}: CardGridProps) {
  const cards = Children.toArray(children);
  if (!loading && cards.length === 0 && empty)
    return (
      <div {...native} data-slot="card-grid" data-empty="true">
        {empty}
      </div>
    );
  return (
    <ul
      {...native}
      aria-label={label}
      aria-busy={loading || undefined}
      data-slot="card-grid"
      className={cn("m-0 grid list-none gap-4 p-0", COLUMNS[minColumnWidth])}
    >
      {loading
        ? Array.from({ length: loadingCards }, (_, index) => (
            <SkeletonCard key={index} />
          ))
        : cards.map((card, index) => (
            <li
              // Children.toArray keys every child; a card without its own
              // key gets its place.
              key={isValidElement(card) ? (card.key ?? index) : index}
              className="flex min-w-0 flex-col *:flex-1"
            >
              {card}
            </li>
          ))}
    </ul>
  );
}
