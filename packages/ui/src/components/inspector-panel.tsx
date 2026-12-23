"use client";

import { useId, useState, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon, type IconName } from "./icon";
import { Truncate } from "./truncate";

export type InspectorPanelProps = NativeAttributes & {
  /** The panel's heading (an h2): what is being edited ("Bar chart"). */
  title: string;
  /** The line under the title ("Column 5, row 2 · 4 × 3"); describes the panel. */
  description?: ReactNode;
  /** A glyph before the title (the widget type's icon), decorative. */
  icon?: IconName;
  /** Controls at the end of the head (a menu's IconButton). */
  actions?: ReactNode;
  /**
   * Lines between the head and the body that stay in sight while the body
   * scrolls ("Content changes apply in every format.", problems).
   */
  notes?: ReactNode;
  /**
   * Controls that stay in sight above the scrolling body: the Title field
   * and the TabsList (the tab panels go in the body; wrap the panel in
   * `Tabs` with `className="h-full"`). 20 px at the sides, 16 px between.
   */
  pinned?: ReactNode;
  /** The fields, one under the other, at the panel's full width. */
  children: ReactNode;
  /** A band pinned to the panel's bottom ("Done", "Delete widget"). */
  footer?: ReactNode;
  /** Layout only (the panel's width or place), never the look. */
  className?: string;
};

/**
 * An editor's column beside the thing it edits (the Studio's inspector):
 * a head, optional notes, a body that scrolls, and a footer pinned to the
 * bottom. It fills the height its region gives it (`h-full`), so the head,
 * the notes and the footer stay in sight and only the body scrolls; in a
 * bottom sheet it fills the sheet.
 *
 * - `pinned` (the Title field, the tabs) stays under the head and the
 *   notes while the body scrolls.
 * - Head: `icon` (16 px, decorative), `title` as an h2 on one line (cut
 *   with an ellipsis, the whole title in its native title while cut),
 *   `description` under it, `actions` at the end.
 * - Body: 20 px at the sides, 16 px between its children, each at the
 *   panel's full width (the readable column is the panel itself); group
 *   fields with InspectorSection. A hairline above it shows only while it
 *   is scrolled (content has gone under the rows above), as the tab
 *   list's edge fade shows only where there is more.
 * - The panel is a group named by its title and described by its
 *   description; native attributes reach it.
 *
 * It sets no width: the region does (304 to 480 px in the Studio).
 */
export function InspectorPanel({
  title,
  description,
  icon,
  actions,
  notes,
  pinned,
  children,
  footer,
  className,
  ...native
}: InspectorPanelProps) {
  const base = useId();
  const titleId = `${base}title`;
  const descriptionId = `${base}description`;
  const described = description !== undefined && description !== null;
  // Whether the body is scrolled away from its top (the hairline above it).
  const [scrolled, setScrolled] = useState(false);
  return (
    <div
      role="group"
      aria-labelledby={titleId}
      aria-describedby={described ? descriptionId : undefined}
      {...native}
      data-slot="inspector-panel"
      className={cn(
        "flex h-full min-h-0 w-full min-w-0 flex-col bg-surface text-ink",
        className,
      )}
    >
      <div
        data-slot="inspector-panel-head"
        className="flex min-w-0 shrink-0 items-start gap-2.5 px-5 pt-4 pb-3"
      >
        {icon ? (
          <span className="flex h-6 shrink-0 items-center text-ink-muted">
            <Icon name={icon} size={16} />
          </span>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2
            id={titleId}
            className="m-0 flex min-w-0 text-[15px] leading-6 font-semibold tracking-[-0.005em] text-ink"
          >
            <Truncate>{title}</Truncate>
          </h2>
          {described ? (
            <p
              id={descriptionId}
              className="m-0 text-[13px] leading-[18px] break-words text-ink-muted tabular-nums"
            >
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div
            data-slot="inspector-panel-actions"
            className="-my-2 -mr-2 flex shrink-0 items-center gap-1"
          >
            {actions}
          </div>
        ) : null}
      </div>
      {notes ? (
        <div
          data-slot="inspector-panel-notes"
          className="flex min-w-0 shrink-0 flex-col gap-2 px-5 pb-3 text-[13px] leading-5 break-words text-ink-muted"
        >
          {notes}
        </div>
      ) : null}
      {pinned ? (
        <div
          data-slot="inspector-panel-pinned"
          className="flex min-w-0 shrink-0 flex-col gap-4 px-5 pb-1"
        >
          {pinned}
        </div>
      ) : null}
      <div
        data-slot="inspector-panel-body"
        data-scrolled={scrolled || undefined}
        onScroll={(event) => {
          const next = event.currentTarget.scrollTop > 0;
          if (next !== scrolled) setScrolled(next);
        }}
        className={cn(
          "flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-4 pb-6",
          "border-t border-transparent transition-[border-color] duration-fast ease-standard data-scrolled:border-line-soft",
        )}
      >
        {children}
      </div>
      {footer ? (
        <div
          data-slot="inspector-panel-footer"
          className="flex min-w-0 shrink-0 flex-wrap items-center gap-2 border-t border-line-soft bg-surface px-5 py-3"
        >
          {footer}
        </div>
      ) : null}
    </div>
  );
}
