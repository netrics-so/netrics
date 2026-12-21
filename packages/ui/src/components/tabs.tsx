"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import {
  cloneElement,
  useEffect,
  useRef,
  type ReactElement,
  type ReactNode,
} from "react";

import { oneCallerElement } from "#lib/caller-element";
import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { mergeChildProps } from "./button";
import { Icon } from "./icon";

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
 * `selected` is the attribute that marks the selected tab: aria-selected
 * for TabsList, aria-current for LinkTabs.
 */
function useScrollEdges<E extends HTMLElement>(
  selected: "aria-selected" | "aria-current" = "aria-selected",
) {
  const ref = useRef<E>(null);
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const update = () => {
      const { start, end } = fadeEdges(list);
      list.toggleAttribute("data-fade-start", start);
      list.toggleAttribute("data-fade-end", end);
    };
    const reveal = () => {
      const tab = list.querySelector<HTMLElement>(
        selected === "aria-selected"
          ? '[aria-selected="true"]'
          : '[aria-current="page"]',
      );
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
      attributeFilter: [selected],
    });
    return () => {
      list.removeEventListener("scroll", update);
      resize?.disconnect();
      selection.disconnect();
    };
  }, [selected]);
  return ref;
}

/** The list's hairline, scrolling and edge fade, shared by both kinds. */
const LIST = [
  "flex min-w-0 gap-1 overflow-x-auto border-b border-line [scrollbar-width:none] phone:gap-2",
  // A fade on each edge that hides more tabs (set by useScrollEdges).
  "[--fade-end:0px] [--fade-start:0px] data-fade-end:[--fade-end:24px] data-fade-start:[--fade-start:24px]",
  "[mask-image:linear-gradient(to_right,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)]",
];

/**
 * A tab's label and accent underline, shared by both kinds: 38 px high,
 * 44 px on phones (a finger's target, as every Button and the menu rows), the
 * label centred in it.
 */
const TAB = [
  "relative inline-flex shrink-0 cursor-pointer items-center rounded-small px-2 pt-2 pb-2.5 text-sm font-[540] whitespace-nowrap text-ink-muted max-phone:min-h-11",
  "transition-colors duration-fast ease-standard hover:text-ink",
  "outline-none focus-visible:focus-ring focus-visible:outline-offset-[-2px]",
  "after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent after:opacity-0 after:transition-opacity after:duration-fast",
];

export function TabsList({
  className,
  ...props
}: WithClassName<TabsPrimitive.List.Props>) {
  const ref = useScrollEdges<HTMLDivElement>();
  return (
    <TabsPrimitive.List
      ref={ref}
      data-slot="tabs-list"
      className={cn(...LIST, className)}
      {...props}
    />
  );
}

/** The figure after a tab's label, as LinkTab shows it. */
const COUNT =
  "rounded-full bg-fill px-1.5 text-xs leading-5 font-semibold text-ink-muted tabular-nums";

export type TabsTriggerProps = WithClassName<TabsPrimitive.Tab.Props> & {
  /** A figure after the label ("12"), already formatted. */
  count?: string;
  /**
   * The tab's content needs attention: an error mark after the label,
   * and these words in the tab's name ("needs attention"), so it is not
   * told by colour alone.
   */
  problem?: string;
};

export function TabsTrigger({
  className,
  count,
  problem,
  children,
  ...props
}: TabsTriggerProps) {
  const marked = count !== undefined || problem !== undefined;
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        ...TAB,
        marked && "gap-1.5",
        "data-active:text-ink data-active:after:opacity-100",
        "disabled:pointer-events-none disabled:opacity-45 data-disabled:pointer-events-none data-disabled:opacity-45",
        className,
      )}
      {...props}
    >
      {children}
      {count !== undefined ? (
        <span data-slot="tabs-trigger-count" className={COUNT}>
          {count}
        </span>
      ) : null}
      {problem !== undefined ? (
        <span data-slot="tabs-trigger-problem" className="inline-flex">
          <Icon name="error" size={14} className="text-bad" />
          <span className="sr-only">{problem}</span>
        </span>
      ) : null}
    </TabsPrimitive.Tab>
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

export type LinkTabsProps = NativeAttributes & {
  /** The navigation's accessible name ("Source"). */
  label: string;
  /** LinkTab elements. */
  children: ReactNode;
};

/*
 * Tabs that are links (spec "Detail page"): each tab is its own URL
 * (`?tab=sync`), so reload and Back keep it, and the page below is the
 * tab's content. Navigation semantics, not a tablist: a `<nav>` named by
 * `label` around a list of links, the current one aria-current="page".
 * Tab moves between them as between any links; there is no tabpanel.
 * The same look as TabsList (hairline, accent underline, edge fade, the
 * current tab scrolled into view), and router-agnostic like Stepper:
 * each LinkTab gets its link element as `render`.
 */
export function LinkTabs({ label, children, ...native }: LinkTabsProps) {
  const ref = useScrollEdges<HTMLUListElement>("aria-current");
  return (
    <nav
      {...native}
      aria-label={label}
      data-slot="link-tabs"
      className="min-w-0"
    >
      <ul
        ref={ref}
        role="list"
        data-slot="link-tabs-list"
        className={cn("relative m-0 list-none p-0", ...LIST)}
      >
        {children}
      </ul>
    </nav>
  );
}

export type LinkTabProps = NativeAttributes & {
  /** The link, without children: `<Link href="?tab=sync" />`. */
  render: ReactElement;
  /** This tab's URL is the page shown: aria-current="page". */
  current?: boolean;
  /** A figure after the label ("12"), already formatted. */
  count?: string;
  children: ReactNode;
};

/** One tab of LinkTabs: a list item holding the `render` link. */
export function LinkTab({
  render,
  current = false,
  count,
  children,
  ...native
}: LinkTabProps) {
  const element = oneCallerElement(render, "LinkTab's render");
  const merged = mergeChildProps(
    {
      ...native,
      "data-slot": "link-tab",
      "aria-current": current ? "page" : undefined,
    },
    element.props,
  );
  merged.className = cn(
    ...TAB,
    "gap-1.5 no-underline",
    "aria-[current=page]:text-ink aria-[current=page]:after:opacity-100",
    element.props.className as string | undefined,
  );
  return (
    <li data-slot="link-tab-item" className="flex shrink-0">
      {cloneElement(
        element,
        merged,
        children,
        count ? (
          <span data-slot="link-tab-count" className={COUNT}>
            {count}
          </span>
        ) : null,
      )}
    </li>
  );
}
