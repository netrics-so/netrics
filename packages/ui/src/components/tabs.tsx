"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";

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

export function TabsList({
  className,
  ...props
}: WithClassName<TabsPrimitive.List.Props>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        "flex min-w-0 gap-1 overflow-x-auto border-b border-line [scrollbar-width:none] phone:gap-2",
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
        "relative shrink-0 cursor-pointer rounded-[8px] px-2 pt-2 pb-2.5 text-sm font-[540] whitespace-nowrap text-ink-muted",
        "transition-colors duration-fast ease-standard hover:text-ink data-active:text-ink",
        "outline-none focus-visible:focus-ring focus-visible:outline-offset-[-2px]",
        "disabled:pointer-events-none disabled:opacity-45",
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
