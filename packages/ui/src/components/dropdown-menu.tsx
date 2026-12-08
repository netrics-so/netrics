"use client";

import { Menu } from "@base-ui/react/menu";
import { useState, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { useLayer } from "#lib/layer-stack";
import { MENU_ROW } from "#lib/menu-row";

import { Icon, type IconName } from "./icon";

/*
 * Registry item (shadcn base-nova "dropdown-menu", Base UI Menu), reduced
 * to what row and item actions need (spec "Layers": row or item actions)
 * and restyled as the mockup's menu: a floating card of 36 px rows (44 px
 * on phones) with an icon each, hairline separators and a danger tone for
 * destructive actions. Submenus, checkbox and radio items are left out
 * until a page needs them.
 *
 * Base UI gives the keyboard: Enter, Space and the arrow keys open from
 * the trigger; arrows move, Home and End jump, typing jumps to the item
 * that starts with the text, Enter runs an item, Escape and Tab close and
 * focus goes back to the trigger. The popup flips and shifts to stay in
 * the viewport (collision padding 8 px) and is never wider than it.
 *
 * Motion: it pops from the trigger's corner (--transform-origin), scaling
 * up from 94 % and moving 4 px (mockup), with the fast duration; it closes
 * the same way backwards. Nothing moves with reduced motion.
 */

export type DropdownMenuProps = Menu.Root.Props;

export function DropdownMenu({ onOpenChange, ...props }: DropdownMenuProps) {
  const [shown, setShown] = useState(props.defaultOpen ?? false);
  const ignores = useLayer(props.open ?? shown);
  return (
    <Menu.Root
      {...props}
      onOpenChange={(next, details) => {
        if (!next && ignores(details)) return;
        setShown(next);
        onOpenChange?.(next, details);
      }}
    />
  );
}

/**
 * The control that opens the menu: a <button> by default, or the element
 * given as `render` (an IconButton, a Button), which keeps its look.
 */
export function DropdownMenuTrigger(props: Menu.Trigger.Props) {
  return <Menu.Trigger data-slot="dropdown-menu-trigger" {...props} />;
}

export type DropdownMenuContentProps = {
  children: ReactNode;
  side?: "top" | "bottom";
  /** Which edge of the trigger the menu lines up with. */
  align?: "start" | "center" | "end";
  className?: string;
} & NativeAttributes;

export function DropdownMenuContent({
  children,
  side = "bottom",
  align = "end",
  className,
  ...native
}: DropdownMenuContentProps) {
  return (
    <Menu.Portal>
      <Menu.Positioner
        side={side}
        align={align}
        sideOffset={6}
        collisionPadding={8}
        className="z-(--z-layer) outline-none"
      >
        <Menu.Popup
          {...native}
          data-slot="dropdown-menu-content"
          className={cn(
            "flex max-h-(--available-height) max-w-[min(20rem,var(--available-width))] min-w-[190px] flex-col overflow-y-auto overscroll-contain",
            "rounded-card bg-surface p-1.5 font-sans text-sm text-ink antialiased shadow-menu outline-none",
            "origin-(--transform-origin) transition-[opacity,scale,translate] duration-fast ease-standard",
            "data-starting-style:scale-[0.94] data-starting-style:opacity-0 data-ending-style:scale-[0.94] data-ending-style:opacity-0",
            "data-[side=bottom]:data-starting-style:-translate-y-1 data-[side=bottom]:data-ending-style:-translate-y-1",
            "data-[side=top]:data-starting-style:translate-y-1 data-[side=top]:data-ending-style:translate-y-1",
            className,
          )}
        >
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

export type DropdownMenuItemProps = Omit<
  Menu.Item.Props,
  "className" | "children"
> & {
  children: ReactNode;
  icon?: IconName;
  /** danger: a destructive action, in the danger colour. */
  tone?: "default" | "danger";
  className?: string;
};

export function DropdownMenuItem({
  children,
  icon,
  tone = "default",
  className,
  ...props
}: DropdownMenuItemProps) {
  return (
    <Menu.Item
      data-slot="dropdown-menu-item"
      data-tone={tone}
      {...props}
      className={cn(
        MENU_ROW,
        "data-disabled:cursor-not-allowed data-disabled:opacity-45",
        tone === "danger"
          ? "text-bad data-highlighted:bg-bad-tint"
          : "text-ink data-highlighted:bg-fill",
        className,
      )}
    >
      {icon ? <Icon name={icon} size={16} /> : null}
      <span className="min-w-0 flex-1 break-words hyphens-auto">
        {children}
      </span>
    </Menu.Item>
  );
}

export function DropdownMenuSeparator({
  className,
  ...native
}: { className?: string } & NativeAttributes) {
  return (
    <Menu.Separator
      {...native}
      data-slot="dropdown-menu-separator"
      className={cn("mx-1 my-1.5 h-px shrink-0 bg-line-soft", className)}
    />
  );
}
