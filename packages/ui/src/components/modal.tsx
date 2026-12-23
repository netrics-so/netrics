"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRef, type ReactNode, type RefObject } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { containEvents } from "#lib/contain-events";
import { FOOTER_TOUCH_TARGETS } from "#lib/focusable";
import { useFinalFocus } from "#lib/final-focus";
import { useInertOutsideRef } from "#lib/inert-outside";
import { useLayer } from "#lib/layer-stack";

import { Icon, type IconName } from "./icon";

/*
 * Registry item (shadcn base-nova "dialog", Base UI Dialog), rebuilt as
 * the mockup's centred modal: the app's confirmation surface (spec
 * "Layers": short, mainly destructive questions that say what will be
 * affected). A card with an optional icon badge, the title, a
 * description, an optional body and the footer's buttons on the right.
 * Below the phone breakpoint it docks to the bottom of the screen.
 *
 * Base UI gives the modal behaviour: focus moves in and is trapped, the
 * page behind is inert and does not scroll, Escape and a press on the
 * backdrop ask to close. Focus returns to returnFocusTo, the trigger of
 * the menu whose item opened it, or where it was (lib/final-focus).
 * lib/layer-stack
 * makes Escape close only the topmost layer, and lib/contain-events keeps
 * its keys from the page's shortcuts.
 *
 * Motion: the backdrop fades, the card rises 8 px and scales up from 96 %
 * (mockup); both run backwards on close, and not at all with reduced
 * motion (the duration tokens are 0 then).
 */

export type ModalTone = "default" | "danger";

export type ModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * The question. Text, or text with a `Verbatim` (a name the reader must
   * read or type exactly: "Delete <Verbatim>Acme</Verbatim>?").
   */
  title: ReactNode;
  /** What will be affected, under the title; describes the dialog. */
  description?: ReactNode;
  /**
   * danger: an alert dialog (it interrupts to warn), with the icon badge
   * in the danger colours.
   */
  tone?: ModalTone;
  icon?: IconName;
  /** The answers, Cancel first and the action last (it sits on the right). */
  footer: ReactNode;
  children?: ReactNode;
  /** Where focus starts; by default the first focusable element. */
  initialFocus?: RefObject<HTMLElement | null>;
  /**
   * Where the focus goes back to on close: the control that opened it.
   * By default the element that had the focus, or the trigger of the menu
   * whose item opened it (lib/final-focus). Pass it when a button opens
   * the modal: Safari and Firefox on macOS do not focus a clicked button.
   */
  returnFocusTo?: RefObject<HTMLElement | null>;
} & NativeAttributes;

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  tone = "default",
  icon,
  footer,
  children,
  initialFocus,
  returnFocusTo,
  ...native
}: ModalProps) {
  const ignores = useLayer(open);
  const popup = useRef<HTMLDivElement>(null);
  // Everything behind it is inert while it is open (#1399).
  const popupRef = useInertOutsideRef(open, popup);
  const finalFocus = useFinalFocus(popup, open, returnFocusTo);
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
          // Also over a flyout this modal is nested in: the flyout dims.
          forceRender
          className={cn(
            "fixed inset-0 z-(--z-layer) bg-scrim backdrop-blur-[2px]",
            "transition-opacity duration-base ease-standard",
            "data-ending-style:opacity-0 data-starting-style:opacity-0",
          )}
        />
        <Dialog.Viewport
          className={cn(
            "fixed inset-0 z-(--z-layer) grid place-items-center-safe overflow-y-auto overscroll-contain p-4",
            // Phone: docked to the bottom, clear of the home indicator.
            "max-phone:items-end-safe max-phone:pb-[max(1rem,env(safe-area-inset-bottom))]",
          )}
        >
          <Dialog.Popup
            {...native}
            data-slot="modal"
            data-tone={tone}
            role={tone === "danger" ? "alertdialog" : "dialog"}
            ref={popupRef}
            initialFocus={initialFocus}
            finalFocus={finalFocus}
            {...containEvents}
            className={cn(
              "flex w-[min(420px,100%)] min-w-0 flex-col rounded-layer bg-surface p-6 font-sans text-sm text-ink antialiased shadow-layer outline-none",
              "origin-bottom transition-[translate,scale,opacity] duration-base ease-standard",
              "data-ending-style:translate-y-2 data-ending-style:scale-[0.96] data-ending-style:opacity-0",
              "data-starting-style:translate-y-2 data-starting-style:scale-[0.96] data-starting-style:opacity-0",
            )}
          >
            {icon ? (
              <div
                data-slot="modal-icon"
                aria-hidden="true"
                className={cn(
                  "mb-3.5 grid size-11 place-items-center rounded-control",
                  tone === "danger"
                    ? "bg-bad-tint text-bad"
                    : "bg-fill text-ink-muted",
                )}
              >
                <Icon name={icon} size={20} />
              </div>
            ) : null}
            <Dialog.Title className="m-0 text-[19px] leading-snug font-semibold tracking-[-0.015em] break-words hyphens-auto">
              {title}
            </Dialog.Title>
            {description ? (
              <Dialog.Description
                // A <div>, not Base UI's <p>: the description may hold
                // block content (a list of what is affected).
                render={<div />}
                className="m-0 mt-1.5 leading-normal break-words text-ink-muted"
              >
                {description}
              </Dialog.Description>
            ) : null}
            {children ? (
              <div data-slot="modal-body" className="mt-4 flex flex-col gap-4">
                {children}
              </div>
            ) : null}
            <div
              data-slot="modal-footer"
              // Phones: buttons fill the row and are 44 px tall (touch targets).
              className={cn(
                "mt-[22px] flex flex-wrap justify-end gap-2 max-phone:*:grow",
                FOOTER_TOUCH_TARGETS,
              )}
            >
              {footer}
            </div>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
