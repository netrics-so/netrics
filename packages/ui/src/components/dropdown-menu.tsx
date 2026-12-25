"use client";

import { Menu } from "@base-ui/react/menu";
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";

import { cn } from "#lib/cn";
import { describedBy, withoutHandlers } from "#lib/disabled-reason";
import { DisabledReason } from "#lib/disabled-reason-tooltip";
import { rememberOpener } from "#lib/final-focus";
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
 * An item that opens a Modal or Flyout hands the menu's trigger to it
 * (lib/final-focus): when that layer closes, the focus goes back to the
 * trigger, as it does when the menu itself closes. The item is gone by
 * then, and Safari and Firefox on macOS never focused the trigger.
 *
 * Motion: it pops from the trigger's corner (--transform-origin), scaling
 * up from 94 % and moving 4 px (mockup), with the fast duration; it closes
 * the same way backwards. Nothing moves with reduced motion.
 */

export type DropdownMenuProps = Menu.Root.Props;

/** The menu's trigger element, for the layer an item opens. */
const TriggerContext = createContext<RefObject<HTMLElement | null> | null>(
  null,
);

export function DropdownMenu({ onOpenChange, ...props }: DropdownMenuProps) {
  const [shown, setShown] = useState(props.defaultOpen ?? false);
  const ignores = useLayer(props.open ?? shown);
  const trigger = useRef<HTMLElement | null>(null);
  return (
    <TriggerContext.Provider value={trigger}>
      <Menu.Root
        {...props}
        onOpenChange={(next, details) => {
          if (!next && ignores(details)) return;
          setShown(next);
          onOpenChange?.(next, details);
        }}
      />
    </TriggerContext.Provider>
  );
}

/**
 * The control that opens the menu: a <button> by default, or the element
 * given as `render` (an IconButton, a Button), which keeps its look.
 */
export function DropdownMenuTrigger({
  ref,
  ...props
}: Menu.Trigger.Props & { ref?: Ref<HTMLButtonElement> }) {
  const trigger = useContext(TriggerContext);
  const merged = useCallback(
    (element: HTMLButtonElement | null) => {
      if (trigger) trigger.current = element;
      // React 19: a ref callback may return its cleanup, which React then
      // calls instead of the callback with null.
      const cleanup = typeof ref === "function" ? ref(element) : undefined;
      if (ref && typeof ref !== "function") ref.current = element;
      return () => {
        if (trigger?.current === element) trigger.current = null;
        if (typeof ref === "function") {
          if (typeof cleanup === "function") cleanup();
          else ref(null);
        } else if (ref) ref.current = null;
      };
    },
    [ref, trigger],
  );
  return (
    <Menu.Trigger data-slot="dropdown-menu-trigger" {...props} ref={merged} />
  );
}

export type DropdownMenuContentProps = {
  children: ReactNode;
  side?: "top" | "bottom";
  /** Which edge of the trigger the menu lines up with. */
  align?: "start" | "center" | "end";
  /**
   * The element it opens beside when something else than its trigger
   * opened it (a row's context menu key, with the trigger hidden): the
   * trigger by default. When it closes, the focus goes back to the
   * control that had it before it opened if the trigger cannot take it.
   */
  anchor?: RefObject<Element | null>;
  className?: string;
} & NativeAttributes;

export function DropdownMenuContent({
  children,
  side = "bottom",
  align = "end",
  anchor,
  className,
  ...native
}: DropdownMenuContentProps) {
  return (
    <Menu.Portal>
      <Menu.Positioner
        side={side}
        align={align}
        anchor={anchor}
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
  "className" | "children" | "render"
> & {
  children: ReactNode;
  icon?: IconName;
  /** danger: a destructive action, in the danger colour. */
  tone?: "default" | "danger";
  /**
   * A link item: the link element to render, such as
   * `<Link href="/sources" />` (its children are the item's). It keeps the
   * menu item role and closes the menu when followed. Disabled, it is a
   * plain disabled item, with no link to follow.
   */
  render?: ReactElement;
  /**
   * Why it is disabled, with disabled: the item stays focusable and the
   * menu open; the reason shows as a tooltip on hover, focus and when the
   * item is activated (tap, click, Enter, Space), is announced then, and
   * describes it.
   */
  disabledReason?: string;
  className?: string;
};

export function DropdownMenuItem({
  children,
  icon,
  tone = "default",
  render,
  disabledReason,
  className,
  onClick,
  disabled,
  "aria-describedby": ownDescribedBy,
  ...props
}: DropdownMenuItemProps) {
  const trigger = useContext(TriggerContext);
  const reasonId = useId();
  const reason = disabled && disabledReason ? disabledReason : undefined;
  const shared = {
    "data-slot": "dropdown-menu-item",
    "data-tone": tone,
    "aria-describedby": describedBy(
      ownDescribedBy,
      reason ? reasonId : undefined,
    ),
    className: cn(
      MENU_ROW,
      "data-disabled:cursor-not-allowed data-disabled:opacity-45",
      "aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
      tone === "danger"
        ? "text-bad data-highlighted:bg-bad-tint"
        : "text-ink data-highlighted:bg-fill",
      className,
    ),
  };
  const content = (
    <>
      {icon ? <Icon name={icon} size={16} /> : null}
      <span className="min-w-0 flex-1 break-words hyphens-auto">
        {children}
      </span>
    </>
  );
  if (render && !disabled)
    return (
      <Menu.LinkItem
        {...(props as Menu.LinkItem.Props)}
        {...shared}
        closeOnClick
        render={render}
        onClick={onClick as Menu.LinkItem.Props["onClick"]}
      >
        {content}
      </Menu.LinkItem>
    );
  if (reason)
    // Not Base UI's disabled, which would swallow the tap that shows the
    // reason: aria-disabled, the menu stays open, DisabledReason
    // neutralises the item and shows the reason on the left.
    return (
      <DisabledReason reason={reason} reasonId={reasonId} side="left">
        <Menu.Item
          {...(withoutHandlers(props) as Menu.Item.Props)}
          {...shared}
          aria-disabled="true"
          closeOnClick={false}
        >
          {content}
        </Menu.Item>
      </DisabledReason>
    );
  return (
    <Menu.Item
      {...props}
      {...shared}
      disabled={disabled}
      onClick={(event: MouseEvent<HTMLDivElement>) => {
        // Whatever this item opens gives the focus back to the trigger.
        rememberOpener(trigger?.current ?? null);
        onClick?.(event as Parameters<NonNullable<typeof onClick>>[0]);
      }}
    >
      {content}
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
