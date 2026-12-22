"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Command as CommandPrimitive } from "cmdk";
import {
  useRef,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { containEvents } from "#lib/contain-events";
import { finalFocus } from "#lib/final-focus";
import { useInertOutsideRef } from "#lib/inert-outside";
import { useLayer } from "#lib/layer-stack";

import { Icon, type IconName } from "./icon";
import { Kbd } from "./kbd";
import { SpinnerMark } from "./spinner";

/*
 * Registry item (shadcn base-nova "command": cmdk's list primitives in the
 * registry's Base UI dialog), rebuilt as the mockup's palette (".pal"): a
 * centred card high on the screen, over a dimmed and blurred page, with
 * the search field, the grouped results and a footer of key hints. Below
 * the phone breakpoint it is a sheet across the top of the screen (the
 * keyboard takes the bottom), with a close button in place of "esc" and
 * no key hints.
 *
 * cmdk gives the combobox: the field keeps the focus, the arrow keys (and
 * Home and End) move the selected row, Enter runs it, the pointer selects
 * what it moves over, and it is announced (aria-activedescendant). Its
 * own filtering and sorting are off: the caller renders exactly the rows
 * to show (apps/web lib/commands/filter.ts), so what is tested is what is
 * seen. Its Ctrl+K/J/N/P bindings are off too: the shortcut that opened
 * the palette closes it.
 *
 * The dialog is Base UI's, as the Modal: focus moves in and is trapped,
 * the page behind is inert, Escape and a press on the backdrop close it,
 * focus returns to where it was. It registers with lib/layer-stack, so
 * it opens above a flyout or a menu and Escape closes only the palette.
 *
 * Motion (mockup): the backdrop fades, the card comes down 8 px from 98 %;
 * backwards on close, not at all with reduced motion (the duration tokens
 * are 0 then). No text of its own: every label is a prop.
 */

export type CommandDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The dialog's name, for screen readers (not shown). */
  title: string;
  /** The combobox's name (cmdk's hidden label of the field). */
  label: string;
  /** The selected row's value (controlled). */
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
  /** Where focus starts; the search field by default. */
  initialFocus?: RefObject<HTMLElement | null>;
} & NativeAttributes;

export function CommandDialog({
  open,
  onOpenChange,
  title,
  label,
  value,
  onValueChange,
  children,
  initialFocus,
  ...native
}: CommandDialogProps) {
  const ignores = useLayer(open);
  const popup = useRef<HTMLDivElement>(null);
  // Everything behind it is inert while it is open (#1399).
  const popupRef = useInertOutsideRef(open, popup);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (!next && ignores(details)) return;
        onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          // Also over a flyout or a menu it opened above: it opened later,
          // so its portal comes later and they dim too (tokens.css).
          forceRender
          className={cn(
            "fixed inset-0 z-(--z-layer) bg-scrim backdrop-blur-[3px]",
            "transition-opacity duration-base ease-standard",
            "data-ending-style:opacity-0 data-starting-style:opacity-0",
          )}
        />
        <Dialog.Viewport
          className={cn(
            "fixed inset-0 z-(--z-layer) flex items-start justify-center overflow-hidden px-4 pt-[12vh]",
            // Phone: a sheet across the top, clear of the notch.
            "max-phone:px-2 max-phone:pt-[max(0.5rem,env(safe-area-inset-top))]",
          )}
        >
          <Dialog.Popup
            {...native}
            data-slot="command-dialog"
            ref={popupRef}
            // The field, however it was opened (a tap too: it is a search).
            initialFocus={
              initialFocus ??
              (() =>
                popup.current?.querySelector<HTMLElement>(
                  '[data-slot="command-input"]',
                ) ?? true)
            }
            finalFocus={finalFocus(popup)}
            {...containEvents}
            className={cn(
              "flex w-full max-w-[620px] min-w-0 flex-col overflow-hidden rounded-layer bg-surface font-sans text-sm text-ink antialiased shadow-layer outline-none",
              "origin-top transition-[translate,scale,opacity] duration-base ease-standard",
              "data-ending-style:-translate-y-2 data-ending-style:scale-[0.98] data-ending-style:opacity-0",
              "data-starting-style:-translate-y-2 data-starting-style:scale-[0.98] data-starting-style:opacity-0",
            )}
          >
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
            <Command label={label} value={value} onValueChange={onValueChange}>
              {children}
            </Command>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export type CommandProps = Omit<
  ComponentProps<typeof CommandPrimitive>,
  "shouldFilter" | "filter" | "vimBindings" | "loop"
>;

/** The combobox itself, unfiltered (the caller renders the rows to show). */
export function Command({ className, ...props }: CommandProps) {
  return (
    <CommandPrimitive
      data-slot="command"
      shouldFilter={false}
      vimBindings={false}
      loop
      className={cn("flex min-h-0 min-w-0 flex-col", className)}
      {...props}
    />
  );
}

export type CommandInputProps = Omit<
  ComponentProps<typeof CommandPrimitive.Input>,
  "value" | "onValueChange"
> & {
  value: string;
  onValueChange: (value: string) => void;
  /**
   * The close control's name ("Close"); with its visible key after it, it
   * is the button's content, so the name holds what it shows (WCAG 2.5.3).
   */
  closeLabel: string;
  /** The key shown on it from the phone breakpoint up ("esc"). */
  closeKey: string;
  onClose: () => void;
};

/** The search field, with the magnifier and the close control. */
export function CommandInput({
  closeLabel,
  closeKey,
  onClose,
  className,
  ...props
}: CommandInputProps) {
  return (
    <div
      data-slot="command-input-row"
      className="flex items-center gap-3 border-b border-line-soft py-1.5 pr-4 pl-4.5 max-phone:pr-1.5 max-phone:pl-4"
    >
      <Icon name="search" size={18} className="text-ink-muted" />
      <CommandPrimitive.Input
        data-slot="command-input"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className={cn(
          // 16 px: also keeps iOS from zooming in on focus.
          "h-11 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-muted",
          className,
        )}
        {...props}
      />
      <button
        type="button"
        data-slot="command-close"
        aria-keyshortcuts="Escape"
        onClick={onClose}
        className={cn(
          "grid h-8 min-w-8 shrink-0 cursor-pointer place-items-center rounded-small text-ink-muted outline-none focus-visible:focus-ring",
          "max-phone:size-11 max-phone:rounded-full max-phone:hover:bg-fill",
        )}
      >
        <span className="sr-only">{closeLabel}</span>
        <Kbd className="max-phone:hidden">{closeKey}</Kbd>
        <Icon name="close" size={18} className="phone:hidden" />
      </button>
    </div>
  );
}

export type CommandListProps = ComponentProps<typeof CommandPrimitive.List>;

/**
 * The results (a listbox); it scrolls, and keeps the selected row in
 * view. With no row to show, hide it (`hidden`: a listbox must hold
 * options) and put CommandEmpty or CommandLoading after it.
 */
export function CommandList({ className, ...props }: CommandListProps) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        "max-h-[min(360px,calc(100dvh-12vh-9rem))] scroll-py-2 overflow-x-hidden overflow-y-auto overscroll-contain p-2",
        "max-phone:max-h-[calc(100dvh-9rem)]",
        className,
      )}
      {...props}
    />
  );
}

export type CommandGroupProps = {
  /** Its small uppercase heading. */
  title: string;
  children: ReactNode;
} & NativeAttributes;

export function CommandGroup({
  title,
  children,
  ...native
}: CommandGroupProps) {
  return (
    <CommandPrimitive.Group
      {...native}
      data-slot="command-group"
      heading={title}
      className={cn(
        "not-first:mt-1",
        "**:[[cmdk-group-heading]]:eyebrow **:[[cmdk-group-heading]]:mx-2.5 **:[[cmdk-group-heading]]:mt-2.5 **:[[cmdk-group-heading]]:mb-1 **:[[cmdk-group-heading]]:leading-4 **:[[cmdk-group-heading]]:text-ink-muted",
      )}
    >
      {children}
    </CommandPrimitive.Group>
  );
}

export type CommandItemProps = {
  /** Unique among the rows: what `value` of the dialog names. */
  value: string;
  /** The row's label; cut on one line. */
  children: string;
  icon?: IconName;
  /** Quieter text at the end (an area, a kind, a shortcut). */
  hint?: string;
  onSelect: () => void;
} & NativeAttributes;

export function CommandItem({
  value,
  children,
  icon,
  hint,
  onSelect,
  ...native
}: CommandItemProps) {
  return (
    <CommandPrimitive.Item
      {...native}
      data-slot="command-item"
      value={value}
      onSelect={onSelect}
      className={cn(
        "flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-2.5 py-2 text-ink outline-none select-none max-phone:min-h-11",
        "data-[selected=true]:bg-background",
      )}
    >
      {icon ? <Icon name={icon} size={18} className="text-ink-muted" /> : null}
      <span data-slot="command-item-label" className="min-w-0 flex-1 truncate">
        {children}
      </span>
      {hint ? (
        <span
          data-slot="command-item-hint"
          className="max-w-[40%] shrink-0 truncate text-xs text-ink-muted"
        >
          {hint}
        </span>
      ) : null}
    </CommandPrimitive.Item>
  );
}

/** The text of a line of the palette that is not a row. */
export type CommandTextProps = { children: ReactNode } & NativeAttributes;

/** A quiet line in a group that is not a row ("12 more: keep typing"). */
export function CommandMore({ children, ...native }: CommandTextProps) {
  return (
    <p
      {...native}
      data-slot="command-more"
      className="m-0 px-2.5 py-1.5 text-xs text-ink-muted"
    >
      {children}
    </p>
  );
}

/** What shows when no row matches; after the (hidden) list. */
export function CommandEmpty({ children, ...native }: CommandTextProps) {
  return (
    <p
      {...native}
      data-slot="command-empty"
      className="m-0 px-4 py-7 text-center break-words text-ink-muted"
    >
      {children}
    </p>
  );
}

/**
 * Something is still loading (the named things): a spinner and what;
 * after the list, aligned with its rows.
 */
export function CommandLoading({ children, ...native }: CommandTextProps) {
  return (
    <p
      {...native}
      role="status"
      data-slot="command-loading"
      className="m-0 flex items-center gap-3 px-4.5 py-2.5 text-ink-muted"
    >
      <SpinnerMark />
      {children}
    </p>
  );
}

/** A one-line note under the results (some of them could not be loaded). */
export function CommandNote({ children, ...native }: CommandTextProps) {
  return (
    <p
      {...native}
      role="status"
      data-slot="command-note"
      className="m-0 flex min-w-0 items-center gap-2 border-t border-line-soft px-4.5 py-2 text-xs text-ink-muted"
    >
      <Icon name="warning" size={14} className="text-warn" />
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </p>
  );
}

export type CommandFooterProps = {
  /** Each a key and what it does: [["↑↓", "move"], …]. */
  hints: readonly (readonly [key: string, action: string])[];
} & NativeAttributes;

/**
 * The key hints at the bottom (mockup ".pal-foot"). Not on phones: they
 * are for a keyboard, and there they would only take room above the
 * on-screen one.
 */
export function CommandFooter({ hints, ...native }: CommandFooterProps) {
  return (
    <div
      {...native}
      data-slot="command-footer"
      aria-hidden="true"
      className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line-soft px-4.5 py-2.5 text-xs text-ink-muted max-phone:hidden"
    >
      {hints.map(([key, action]) => (
        <span key={key} className="inline-flex items-center gap-1.5">
          <Kbd>{key}</Kbd>
          {action}
        </span>
      ))}
    </div>
  );
}
