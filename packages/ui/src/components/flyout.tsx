"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRef, type ReactNode, type RefObject } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { containEvents } from "#lib/contain-events";
import { FOCUSABLE, FOOTER_TOUCH_TARGETS } from "#lib/focusable";
import { useFinalFocus } from "#lib/final-focus";
import { useInertOutsideRef } from "#lib/inert-outside";
import { useLayer } from "#lib/layer-stack";

import { IconButton } from "./icon-button";

/*
 * Registry item (shadcn base-nova "sheet", Base UI Dialog), rebuilt as the
 * mockup's flyout: the app's create and edit surface (spec "Layers"). A
 * 480 px card that slides in from the right, 12 px from the edges, over the
 * dimmed list; below the phone breakpoint a bottom sheet that leaves the
 * top 48 px of the page visible. Header with icon, title, one line of
 * context and close; a body that scrolls on its own; a footer pinned at
 * the bottom with the actions on the right and an optional destructive
 * action on the left (footerStart).
 *
 * Modal: focus moves into the body (the first field, not the close
 * button) and is trapped; the page behind is inert and does not scroll;
 * on close focus returns to returnFocusTo, the trigger of the menu whose
 * item opened it, or where it was (lib/final-focus). With unsaved changes (dirty),
 * Escape, a press on the backdrop and the close button call
 * onDiscardRequest instead of closing: the caller asks (a Modal) and
 * closes itself. lib/layer-stack makes Escape close only the topmost
 * layer: a Select, menu or modal open over the flyout closes first.
 *
 * Motion: slides in with the slow duration and the standard easing (the
 * mockup's .42 s), out the same way; on phones it rises from the bottom.
 * Nothing moves with reduced motion.
 */

export type FlyoutProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** One line under the title: what is created or edited, and where. */
  description?: string;
  /** A 40 px tile left of the title: a provider's initials or an icon. */
  icon?: ReactNode;
  /** The actions on the right: Cancel, then the primary action. */
  footer: ReactNode;
  /** An action on the left of the footer, such as Delete when editing. */
  footerStart?: ReactNode;
  children: ReactNode;
  /** The close button's accessible name and tooltip. */
  closeLabel: string;
  /**
   * Where the focus goes back to on close: the control that opened it.
   * By default the element that had the focus, or the trigger of the menu
   * whose item opened it (lib/final-focus). Pass it when a button opens
   * the flyout: Safari and Firefox on macOS do not focus a clicked button.
   */
  returnFocusTo?: RefObject<HTMLElement | null>;
  /**
   * Where the focus goes as it opens: `"field"` (the default), the first
   * control of the body (the popup itself on touch, so the on-screen
   * keyboard does not cover it); `"popup"`, the popup itself everywhere,
   * for a flyout whose first job is to say what is wrong (a notice above
   * its fields): nothing scrolls, a stray key edits nothing, a screen
   * reader reads its title and description, and Tab reaches the close
   * button, then the body.
   */
  initialFocus?: "field" | "popup";
} & NativeAttributes &
  (
    | { dirty?: false; onDiscardRequest?: undefined }
    | {
        /**
         * Unsaved changes: closing asks first (onDiscardRequest). Required
         * together: a dirty flyout without the handler could not close.
         */
        dirty: boolean;
        onDiscardRequest: () => void;
      }
  );

export function Flyout({
  open,
  onOpenChange,
  title,
  description,
  icon,
  footer,
  footerStart,
  children,
  dirty = false,
  onDiscardRequest,
  closeLabel,
  returnFocusTo,
  initialFocus = "field",
  ...native
}: FlyoutProps) {
  const ignores = useLayer(open);
  const body = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  // Everything behind it is inert while it is open (#1399).
  const popupRef = useInertOutsideRef(open, popup);
  const finalFocus = useFinalFocus(popup, open, returnFocusTo);
  const requestClose = () => {
    if (dirty && onDiscardRequest) onDiscardRequest();
    else onOpenChange(false);
  };
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (next) return onOpenChange(true);
        if (ignores(details)) return;
        if (dirty && onDiscardRequest) {
          details.cancel();
          onDiscardRequest();
          return;
        }
        onOpenChange(false);
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          forceRender
          className={cn(
            "fixed inset-0 z-(--z-layer) bg-scrim backdrop-blur-[2px]",
            "transition-opacity duration-base ease-standard",
            "data-ending-style:opacity-0 data-starting-style:opacity-0",
          )}
        />
        <Dialog.Popup
          {...native}
          data-slot="flyout"
          ref={popupRef}
          finalFocus={finalFocus}
          // The first field of the body; on touch Base UI's default, so
          // the on-screen keyboard does not cover a field as it opens. With
          // initialFocus "popup" the popup itself.
          initialFocus={(type) =>
            initialFocus === "popup"
              ? (popup.current ?? true)
              : type === "touch"
                ? true
                : (body.current?.querySelector<HTMLElement>(FOCUSABLE) ?? true)
          }
          {...containEvents}
          className={cn(
            "fixed top-3 right-3 bottom-3 z-(--z-layer) flex w-[min(480px,calc(100%-24px))] flex-col overflow-hidden",
            "rounded-layer bg-surface font-sans text-sm text-ink antialiased shadow-layer outline-none",
            "transition-[translate] duration-slow ease-standard",
            "data-ending-style:translate-x-[calc(100%+24px)] data-starting-style:translate-x-[calc(100%+24px)]",
            // Phone: a bottom sheet, as tall as its content, at most the
            // dynamic viewport less 48 px of page. dvh follows the
            // browser's bars, not the on-screen keyboard (iOS Safari
            // overlays it): checked on the first real form (milestone 18).
            "max-phone:inset-x-0 max-phone:top-auto max-phone:bottom-0 max-phone:max-h-[calc(100dvh-48px)] max-phone:w-auto max-phone:rounded-b-none",
            "max-phone:data-ending-style:translate-x-0 max-phone:data-ending-style:translate-y-full",
            "max-phone:data-starting-style:translate-x-0 max-phone:data-starting-style:translate-y-full",
          )}
        >
          <div
            data-slot="flyout-header"
            className="flex shrink-0 items-start gap-3 px-[22px] pt-[22px] pb-4"
          >
            {icon ? (
              <div
                data-slot="flyout-icon"
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-control bg-fill text-[13px] font-bold text-ink-muted"
              >
                {icon}
              </div>
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5">
              <Dialog.Title className="m-0 text-[19px] leading-snug font-semibold tracking-[-0.015em] break-words hyphens-auto">
                {title}
              </Dialog.Title>
              {description ? (
                <Dialog.Description className="m-0 text-[13px] leading-snug break-words text-ink-muted">
                  {description}
                </Dialog.Description>
              ) : null}
            </div>
            <IconButton
              icon="close"
              label={closeLabel}
              variant="ghost"
              data-slot="flyout-close"
              // 44 px on phones (touch target), 40 px elsewhere.
              className="-mt-1 -mr-2 max-phone:size-11"
              onClick={requestClose}
            />
          </div>
          <div
            ref={body}
            data-slot="flyout-body"
            className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto overscroll-contain px-[22px] pt-1.5 pb-[22px]"
          >
            {children}
          </div>
          <div
            data-slot="flyout-footer"
            className={cn(
              "flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line-soft bg-subtle px-[22px] pt-3.5",
              // Phones: 44 px buttons (touch targets), footerStart's included.
              "pb-[max(0.875rem,env(safe-area-inset-bottom))] max-phone:*:grow",
              FOOTER_TOUCH_TARGETS,
            )}
          >
            {footerStart ? (
              <div
                data-slot="flyout-footer-start"
                className="mr-auto flex min-w-0"
              >
                {footerStart}
              </div>
            ) : null}
            {footer}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
