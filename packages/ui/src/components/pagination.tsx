"use client";

import { cloneElement, type ReactElement, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon } from "./icon";

/*
 * The footer of a paged table (spec "Data table"): a band on --subtle
 * with a top hairline, the range at the start ("1–25 of 212", built by
 * the caller) and the pages at the end. Pages are links (the page is URL
 * state, `?page=`), made by the caller's `link` (the app's Link), so Back
 * and reload keep the page.
 *
 * Previous and next are round icon links named for assistive
 * technology; at the first and last page they stay in place, dimmed,
 * as a link without href marked aria-disabled. The page numbers show
 * from 720 px: at most seven entries, the first and last always, gaps
 * as an ellipsis only where they hide two pages or more (1 … 9 10 11 …
 * 20), so the row keeps its width as the page changes. The current page
 * is raised like the SegmentedControl's chosen segment.
 *
 * `page` is clamped into 1…max(1, pageCount): `?page=99` of 4 shows page
 * 4, `0`, `-1` and NaN page 1 (Review Focus 2).
 */

export type PaginationProps = {
  /** The navigation's accessible name. */
  label: string;
  page: number;
  pageCount: number;
  /** "1–25 of 212", built by the caller. */
  rangeText: string;
  previousLabel: string;
  nextLabel: string;
  pageLabel: (page: number) => string;
  link: (
    page: number,
    props: {
      "aria-label"?: string;
      "aria-current"?: "page";
      children: ReactNode;
    },
  ) => ReactElement;
  className?: string;
} & NativeAttributes;

/** The page list: numbers, and "gap" for an ellipsis. At most seven entries. */
export function pageEntries(page: number, count: number): (number | "gap")[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, "gap", count];
  if (page >= count - 3)
    return [1, "gap", count - 4, count - 3, count - 2, count - 1, count];
  return [1, "gap", page - 1, page, page + 1, "gap", count];
}

const ROUND =
  "grid size-8 shrink-0 place-items-center rounded-full text-ink-muted outline-none max-phone:size-11";

const PAGE =
  "grid h-8 min-w-8 place-items-center rounded-small px-1.5 text-[13px] font-medium tabular-nums no-underline outline-none";

const ACTIVE =
  "cursor-pointer transition-[background-color,color,box-shadow] duration-fast ease-standard hover:bg-fill hover:text-ink focus-visible:focus-ring focus-visible:outline-offset-0";

export function Pagination({
  label,
  page,
  pageCount,
  rangeText,
  previousLabel,
  nextLabel,
  pageLabel,
  link,
  className,
  ...native
}: PaginationProps) {
  const count = Math.max(1, Math.floor(pageCount) || 1);
  const current = Math.min(count, Math.max(1, Math.floor(page) || 1));
  const linked = (
    target: number,
    props: Parameters<PaginationProps["link"]>[1],
    classes: string,
  ) => {
    const element = link(target, props);
    return cloneElement(element as ReactElement<{ className?: string }>, {
      className: cn(
        classes,
        (element.props as { className?: string }).className,
      ),
    });
  };
  const step = (
    target: number,
    name: string,
    icon: "chevron-left" | "chevron-right",
  ) =>
    target < 1 || target > count ? (
      <span
        role="link"
        aria-disabled="true"
        aria-label={name}
        className={cn(ROUND, "cursor-not-allowed opacity-45")}
      >
        <Icon name={icon} size={16} />
      </span>
    ) : (
      linked(
        target,
        { "aria-label": name, children: <Icon name={icon} size={16} /> },
        cn(ROUND, ACTIVE),
      )
    );
  return (
    <nav
      {...native}
      aria-label={label}
      data-slot="pagination"
      className={cn(
        "flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line-soft bg-subtle px-4 py-2 phone:px-5",
        className,
      )}
    >
      <p className="m-0 min-w-0 text-[13px] leading-5 break-words text-ink-muted tabular-nums">
        {rangeText}
      </p>
      {count > 1 ? (
        <div className="flex items-center gap-1">
          {step(current - 1, previousLabel, "chevron-left")}
          <ul
            role="list"
            className="m-0 flex list-none items-center gap-0.5 p-0 max-phone:hidden"
          >
            {pageEntries(current, count).map((entry, index) =>
              entry === "gap" ? (
                <li
                  key={`gap-${index}`}
                  data-slot="pagination-page"
                  aria-hidden="true"
                  className="grid h-8 min-w-6 place-items-center text-[13px] text-ink-muted"
                >
                  …
                </li>
              ) : (
                <li key={entry} data-slot="pagination-page" className="flex">
                  {linked(
                    entry,
                    {
                      "aria-label": pageLabel(entry),
                      "aria-current": entry === current ? "page" : undefined,
                      children: entry,
                    },
                    cn(
                      PAGE,
                      entry === current
                        ? "bg-surface text-ink shadow-raised focus-visible:focus-ring focus-visible:outline-offset-0"
                        : cn("text-ink-muted", ACTIVE),
                    ),
                  )}
                </li>
              ),
            )}
          </ul>
          {step(current + 1, nextLabel, "chevron-right")}
        </div>
      ) : null}
    </nav>
  );
}
