"use client";

import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
} from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { Icon } from "@netrics/ui/components/icon";
import { IconButton } from "@netrics/ui/components/icon-button";
import { SlideThumbnail } from "@netrics/ui/components/slide-thumbnail";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Tooltip } from "@netrics/ui/components/tooltip";
import { Truncate } from "@netrics/ui/components/truncate";
import { cn } from "@netrics/ui/lib/cn";

import { useLocale, useT } from "@/lib/i18n/client";
import type { SlideDrawing } from "@/lib/screens";
import type { StudioSlide } from "@/lib/studio-document";
import { slideTitle } from "@/lib/studio-widgets";

import { slideTargetId } from "../shared/studio-targets";

/** Pointer handlers that move a slide (the hook's, on the handle). */
export type RowDrag = {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
};

export type SlideRowProps = {
  slide: StudioSlide;
  /** Its place in the rotation, from 0. */
  index: number;
  /** How many slides the dashboard has. */
  count: number;
  selected: boolean;
  /** Its own duration, else the dashboard's default. */
  seconds: number;
  /** It has a problem (Check). */
  problems: boolean;
  /** Widgets cut off on TVs (#241). */
  cutOff: number;
  drawing: SlideDrawing;
  /**
   * The rail is compact (88 px): behaviour only (the tooltip with the
   * row's name, a drag of the whole row). What shows is drawn by the
   * rail's container width.
   */
  compact: boolean;
  /** Below the slide limit: Duplicate is offered. */
  canAdd: boolean;
  /** "A dashboard has at most 12 slides.": why Duplicate is not. */
  fullReason: string;
  /** Where a dragged slide would land, beside this row. */
  drop: "before" | "after" | null;
  /** This row is being dragged to another place. */
  moving: boolean;
  itemRef: Ref<HTMLLIElement>;
  buttonRef: Ref<HTMLButtonElement>;
  onSelect: () => void;
  /** The rail's keys (arrows, Home, End, Alt+arrows, Delete). */
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  drag: RowDrag;
  onDuplicate: () => void;
  /** Moves it to this index. */
  onMove: (to: number) => void;
  onDelete: () => void;
};

/**
 * "1 of 5: Sales, 20 seconds, hidden on screens, …": the row's accessible
 * name, and in the compact rail its tooltip.
 */
export function useRowLabel(): (
  input: Pick<
    SlideRowProps,
    "slide" | "index" | "count" | "seconds" | "problems" | "cutOff"
  >,
) => string {
  const locale = useLocale();
  const t = useT("studio.rail");
  return ({ slide, index, count, seconds, problems, cutOff }) =>
    t("itemLabel", {
      number: index + 1,
      count,
      title: slideTitle(slide, index, locale),
      seconds,
      hidden: slide.enabled ? "no" : "yes",
      problems: problems ? "yes" : "no",
      cutOff,
    });
}

/**
 * One slide in the rail (spec "The slides rail"): a button that selects
 * it (`aria-current` on the selected one) with its thumbnail, number and
 * name, its seconds and its marks; a drag handle (pointer only, hidden
 * from assistive technology: the keys are the accessible way) and a row
 * menu (Duplicate, Move up, Move down, Delete). In the compact rail the
 * row is the thumbnail with its number and a dot for its marks; its name,
 * seconds and marks are the button's name and tooltip; the menu opens by
 * Shift+F10 and the context menu key, and a drag of the whole row moves
 * it.
 */
export function SlideRow(props: SlideRowProps) {
  const {
    slide,
    index,
    count,
    selected,
    seconds,
    problems,
    cutOff,
    drawing,
    compact,
    canAdd,
    fullReason,
    drop,
    moving,
    itemRef,
    buttonRef,
    onSelect,
    onKeyDown,
    drag,
    onDuplicate,
    onMove,
    onDelete,
  } = props;
  const locale = useLocale();
  const t = useT("studio.rail");
  const label = useRowLabel()(props);
  const title = slideTitle(slide, index, locale);
  const marked = !slide.enabled || problems || cutOff > 0;
  const [menu, setMenu] = useState<"trigger" | "row" | null>(null);
  const row = useRef<HTMLLIElement>(null);

  const openFromRow = () => setMenu("row");

  return (
    <li
      ref={(element) => {
        row.current = element;
        if (typeof itemRef === "function") return itemRef(element);
        if (itemRef) itemRef.current = element;
      }}
      data-moving={moving || undefined}
      className="group/row relative data-moving:opacity-60"
    >
      {drop === "before" ? (
        <span
          aria-hidden="true"
          className="absolute inset-x-1 -top-1 h-0.5 rounded-full bg-accent"
        />
      ) : null}
      <span
        aria-hidden="true"
        onPointerDown={drag.onPointerDown}
        onPointerMove={drag.onPointerMove}
        onPointerUp={drag.onPointerUp}
        onPointerCancel={drag.onPointerCancel}
        className={cn(
          "absolute start-0 top-1/2 z-1 grid h-8 w-5 -translate-y-1/2 cursor-grab touch-none place-items-center text-ink-muted select-none",
          "opacity-0 transition-opacity duration-fast ease-standard group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100",
          // The compact rail drags by the whole row, but not by touch,
          // which scrolls the rail: on coarse pointers the handle is a
          // strip above the thumbnail, and only it takes the touch; the
          // row's menu sits at its end (Task 20).
          "@max-[159px]/stage-rail:hidden",
          "@max-[159px]/stage-rail:pointer-coarse:static @max-[159px]/stage-rail:pointer-coarse:grid @max-[159px]/stage-rail:pointer-coarse:h-10 @max-[159px]/stage-rail:pointer-coarse:w-full @max-[159px]/stage-rail:pointer-coarse:translate-y-0 @max-[159px]/stage-rail:pointer-coarse:justify-items-start @max-[159px]/stage-rail:pointer-coarse:ps-2.5",
        )}
      >
        <Icon name="grip" size={14} />
      </span>
      <Tooltip content={label} side="right" disabled={!compact}>
        <button
          ref={buttonRef}
          type="button"
          id={slideTargetId(slide.id)}
          aria-current={selected ? "true" : undefined}
          aria-label={label}
          onClick={onSelect}
          onKeyDown={(event) => {
            if (
              event.key === "ContextMenu" ||
              (event.shiftKey && event.key === "F10")
            ) {
              event.preventDefault();
              openFromRow();
              return;
            }
            onKeyDown(event);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            openFromRow();
          }}
          // The compact row has no handle: the whole row is dragged by a
          // mouse or a pen; a touch scrolls the rail (the handle above).
          {...(compact
            ? {
                ...drag,
                onPointerDown: (event: PointerEvent<HTMLElement>) => {
                  if (event.pointerType !== "touch") drag.onPointerDown(event);
                },
              }
            : {})}
          className={cn(
            "flex w-full min-w-0 cursor-pointer items-start gap-2 rounded-small py-1.5 ps-5 pe-1.5 text-start text-ink outline-none",
            "hover:bg-fill focus-visible:focus-ring aria-[current]:bg-subtle",
            "@max-[159px]/stage-rail:p-1.5",
          )}
        >
          <span className="relative w-16 shrink-0 @max-[159px]/stage-rail:w-full">
            <SlideThumbnail {...drawing} />
            <span
              aria-hidden="true"
              className="absolute start-1 top-1 hidden rounded-full bg-surface px-1.5 text-[11px] leading-4 font-semibold text-ink tabular-nums shadow-pill @max-[159px]/stage-rail:block"
            >
              {index + 1}
            </span>
            {marked ? (
              <span
                aria-hidden="true"
                className="absolute end-1 top-1 hidden size-2.5 rounded-full bg-warn ring-2 ring-surface @max-[159px]/stage-rail:block"
              />
            ) : null}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-1 @max-[159px]/stage-rail:hidden">
            <span className="flex min-w-0 gap-1 text-[13px] leading-5 font-medium">
              <span className="shrink-0 text-ink-muted tabular-nums">
                {index + 1}
              </span>
              <Truncate>{title}</Truncate>
            </span>
            <span className="flex flex-wrap items-center gap-1 text-xs leading-4 text-ink-muted">
              <span className="me-0.5 tabular-nums">
                {t("seconds", { seconds })}
              </span>
              {slide.enabled ? null : (
                <StatusChip tone="neutral">{t("hidden")}</StatusChip>
              )}
              {problems ? (
                <StatusChip tone="warning">{t("check")}</StatusChip>
              ) : null}
              {cutOff > 0 ? (
                <StatusChip tone="warning">
                  {t("cutOff", { count: cutOff })}
                </StatusChip>
              ) : null}
            </span>
          </span>
        </button>
      </Tooltip>
      <DropdownMenu
        open={menu !== null}
        onOpenChange={(open) => setMenu(open ? (menu ?? "trigger") : null)}
      >
        <DropdownMenuTrigger
          render={
            <IconButton
              icon="more"
              label={t("menu", { title })}
              className={cn(
                "absolute end-1 top-1 opacity-0 transition-opacity duration-fast ease-standard",
                "group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100 aria-expanded:opacity-100",
                // Compact: by the context menu key and Shift+F10, and on a
                // coarse pointer in sight at the grip strip's end, as a
                // touch has no other way to it (Task 20).
                "@max-[159px]/stage-rail:hidden @max-[159px]/stage-rail:pointer-coarse:grid @max-[159px]/stage-rail:pointer-coarse:end-0 @max-[159px]/stage-rail:pointer-coarse:top-0",
              )}
            />
          }
        />
        <DropdownMenuContent
          align="start"
          anchor={menu === "row" ? row : undefined}
        >
          <DropdownMenuItem
            icon="copy"
            disabled={!canAdd}
            disabledReason={fullReason}
            onClick={onDuplicate}
          >
            {t("duplicate")}
          </DropdownMenuItem>
          <DropdownMenuItem
            icon="arrow-up"
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
          >
            {t("menuMoveUp")}
          </DropdownMenuItem>
          <DropdownMenuItem
            icon="arrow-down"
            disabled={index === count - 1}
            onClick={() => onMove(index + 1)}
          >
            {t("menuMoveDown")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            icon="trash"
            tone="danger"
            disabled={count <= 1}
            disabledReason={t("needsOne")}
            onClick={onDelete}
          >
            {t("menuDelete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {drop === "after" ? (
        <span
          aria-hidden="true"
          className="absolute inset-x-1 -bottom-1 h-0.5 rounded-full bg-accent"
        />
      ) : null}
    </li>
  );
}
