"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { useEffect, useRef } from "react";

import { cn } from "#lib/cn";

/** Our wrappers take a plain class string, merged with their own. */
type WithClassName<P> = Omit<P, "className"> & { className?: string };

/*
 * Registry item (shadcn base-nova "tabs", Base UI), restyled to the
 * mockup: plain labels on a hairline, the selected one in ink with an
 * accent underline. Base UI gives the roles and the keyboard: arrow keys
 * move between tabs, Home and End jump.
 */

export function Tabs({
  className,
  ...props
}: WithClassName<TabsPrimitive.Root.Props>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex min-w-0 flex-col gap-4", className)}
      {...props}
    />
  );
}

/** Width of the edge fade, and how far clear of it a revealed tab sits. */
const FADE = 24;

/** Which edges of a scrolling list hide more content (whole pixels only). */
export function fadeEdges(list: {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}): { start: boolean; end: boolean } {
  return {
    start: list.scrollLeft > 1,
    end: list.scrollWidth - list.clientWidth - list.scrollLeft > 1,
  };
}

/** The scrollLeft that shows a tab whole, clear of the fade by `pad`. */
export function revealScrollLeft(
  list: { scrollLeft: number; clientWidth: number },
  tab: { offsetLeft: number; offsetWidth: number },
  pad: number,
): number {
  const right = tab.offsetLeft + tab.offsetWidth;
  if (tab.offsetLeft - pad < list.scrollLeft)
    return Math.max(0, tab.offsetLeft - pad);
  if (right + pad > list.scrollLeft + list.clientWidth)
    return right + pad - list.clientWidth;
  return list.scrollLeft;
}

/**
 * Keeps the list's data-fade-start / data-fade-end in step with its scroll
 * position and size, and scrolls the selected tab into view when the list
 * mounts and when the selection changes. Only the list scrolls, never the
 * page (no scrollIntoView). Left-to-right only, like the admin interface.
 */
function useScrollEdges() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const update = () => {
      const { start, end } = fadeEdges(list);
      list.toggleAttribute("data-fade-start", start);
      list.toggleAttribute("data-fade-end", end);
    };
    const reveal = () => {
      const tab = list.querySelector<HTMLElement>('[aria-selected="true"]');
      if (tab) list.scrollLeft = revealScrollLeft(list, tab, FADE);
      update();
    };
    reveal();
    list.addEventListener("scroll", update, { passive: true });
    // Without ResizeObserver (old browsers, jsdom) the edges follow the
    // scroll and the selection only.
    const resize =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reveal);
    resize?.observe(list);
    for (const tab of list.children) resize?.observe(tab);
    const selection = new MutationObserver(reveal);
    selection.observe(list, {
      subtree: true,
      attributeFilter: ["aria-selected"],
    });
    return () => {
      list.removeEventListener("scroll", update);
      resize?.disconnect();
      selection.disconnect();
    };
  }, []);
  return ref;
}

export function TabsList({
  className,
  ...props
}: WithClassName<TabsPrimitive.List.Props>) {
  const ref = useScrollEdges();
  return (
    <TabsPrimitive.List
      ref={ref}
      data-slot="tabs-list"
      className={cn(
        "flex min-w-0 gap-1 overflow-x-auto border-b border-line [scrollbar-width:none] phone:gap-2",
        // A fade on each edge that hides more tabs (set by useScrollEdges).
        "[--fade-end:0px] [--fade-start:0px] data-fade-end:[--fade-end:24px] data-fade-start:[--fade-start:24px]",
        "[mask-image:linear-gradient(to_right,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)]",
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: WithClassName<TabsPrimitive.Tab.Props>) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative shrink-0 cursor-pointer rounded-small px-2 pt-2 pb-2.5 text-sm font-[540] whitespace-nowrap text-ink-muted",
        "transition-colors duration-fast ease-standard hover:text-ink data-active:text-ink",
        "outline-none focus-visible:focus-ring focus-visible:outline-offset-[-2px]",
        "disabled:pointer-events-none disabled:opacity-45 data-disabled:pointer-events-none data-disabled:opacity-45",
        "after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent after:opacity-0 after:transition-opacity after:duration-fast data-active:after:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: WithClassName<TabsPrimitive.Panel.Props>) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn(
        "min-w-0 rounded-control text-sm outline-none focus-visible:focus-ring",
        className,
      )}
      {...props}
    />
  );
}
