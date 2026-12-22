"use client";

import { Banner } from "@netrics/ui/components/banner";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { useT } from "@/lib/i18n/client";

/*
 * The one lifecycle of a form in a flyout (goal, screen, pairing, new
 * theme, new dashboard, and the other GuardedFlyout forms), so every one
 * behaves the same:
 *
 * - Each opening is a new form: `useOpenings` counts the openings, and the
 *   caller keys its panel by the count (a remount, so every hook in it
 *   starts over), renders nothing before the first opening, and keeps the
 *   last panel while the flyout slides out.
 * - Cancel, Escape and the close button ask before unsaved work is
 *   dropped (one question at a time, none while the form is sending);
 *   Back, a link and the palette ask through GuardedFlyout's guard.
 * - The flyout closes by itself only when nothing is unsaved, or after
 *   Leave at browser Back: `flyoutProps.onOpenChange` is the guarded one.
 * - After a save the form turns clean and then closes (`closeWhenClean`):
 *   the guard has seen it clean by then, so closing (Back for a flyout
 *   that is URL state) asks nothing and leaves no entry behind. A save
 *   that navigates to what it made (a new theme, a new dashboard) needs
 *   no close.
 * - A failed save that belongs to no field is told once, at the top of
 *   the form, and takes the focus (`FormFailure`), as the spec asks of
 *   Create dashboard.
 * - Save on an edit form with nothing changed is disabled with the reason
 *   ("No changes to save."), as the theme editor and the product flyouts
 *   do: `unchangedReason`.
 */

/**
 * How many times the flyout has opened: 0 before the first opening (1
 * when it renders open from the start), one more with each opening.
 */
export function useOpenings(open: boolean): number {
  const [opening, setOpening] = useState(open ? 1 : 0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening((count) => count + 1);
  }
  return opening;
}

export type FormFlyout = {
  /** Cancel's handler: asks first while dirty; nothing while busy. */
  requestClose: () => void;
  /** After a success: close once the form has rendered clean. */
  closeWhenClean: () => void;
  /** Spread onto the GuardedFlyout. */
  flyoutProps: {
    open: boolean;
    dirty: boolean;
    onOpenChange: (open: boolean) => void;
    onDiscardRequest: () => void;
  };
  /** The discard question's dialog: render it beside the flyout. */
  dialog: ReactNode;
};

export function useFormFlyout({
  open,
  dirty,
  busy,
  onClose,
  discard,
  onDiscard,
}: {
  open: boolean;
  /** Unsaved work in the form (false for a role that only reads). */
  dirty: boolean;
  /** Sending: nothing closes it, nothing is asked. */
  busy: boolean;
  /** Closes the flyout (the page's `close()`). */
  onClose: () => void;
  /**
   * The discard question's title and text; the buttons are common
   * ("Discard", "Keep editing") unless it names its own (a value shown
   * once is not discarded but left: "Close without copying").
   */
  discard: { title: string; text: string; confirm?: string; cancel?: string };
  /** The work was discarded (drop what goes with it, a conflict choice). */
  onDiscard?: () => void;
}): FormFlyout {
  const common = useT("common");
  const confirm = useConfirmation();
  const asking = useRef(false);
  const [closing, setClosing] = useState(false);

  // GuardedFlyout's guard is a child: its effect has seen the form clean
  // before this one closes, so the close asks nothing. Not once it is
  // closed already (Leave at Back while the save ran): a second close
  // would step back once more.
  useEffect(() => {
    if (!closing || dirty) return;
    setClosing(false);
    if (open) onClose();
  }, [closing, dirty, open, onClose]);

  async function askToDiscard() {
    if (asking.current || busy) return;
    asking.current = true;
    const sure = await confirm.ask({
      title: discard.title,
      text: discard.text,
      confirm: discard.confirm ?? common("discard"),
      cancel: discard.cancel ?? common("keepEditing"),
      destructive: true,
    });
    asking.current = false;
    if (!sure) return;
    onDiscard?.();
    onClose();
  }

  const requestClose = () =>
    busy ? undefined : dirty ? void askToDiscard() : onClose();
  const closeWhenClean = useCallback(() => setClosing(true), []);

  return {
    requestClose,
    closeWhenClean,
    flyoutProps: {
      open,
      dirty,
      // Closed this way only when nothing is unsaved, or after Leave at
      // browser Back (GuardedFlyout): no second question.
      onOpenChange: (next) => (next || busy ? undefined : onClose()),
      onDiscardRequest: () => void askToDiscard(),
    },
    dialog: confirm.dialog,
  };
}

/**
 * Why Save is disabled on an edit form with nothing changed, or null:
 * spread as `disabledReason` (the button says why, a press does nothing).
 */
export function useUnchangedReason(changed: boolean): string | null {
  const common = useT("common");
  return changed ? null : common("nothingToSave");
}

/**
 * A failed save that belongs to no field: an error Banner at the top of
 * the form that takes the focus each time a failure is told (also the
 * same words again), so it is read at once and not missed under the
 * fields. `failure` is null while there is none; `attempt` tells a new
 * failure with the same words apart (the form's own count of tries).
 * Also the error line of a card on a page that is not a flyout (the
 * Account page's cards), with a test id of its own.
 */
export function FormFailure({
  title,
  children,
  attempt,
  "data-testid": testId = "form-failure",
}: {
  /** The failure's title (its message when it has no other text). */
  title: string | null;
  children?: ReactNode;
  attempt?: number;
  "data-testid"?: string;
}) {
  const banner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (title !== null) banner.current?.focus();
  }, [title, attempt]);
  if (title === null) return null;
  return (
    <Banner
      ref={banner}
      tone="error"
      role="alert"
      tabIndex={-1}
      title={title}
      className="outline-none focus-visible:focus-ring"
      data-testid={testId}
    >
      {children}
    </Banner>
  );
}
