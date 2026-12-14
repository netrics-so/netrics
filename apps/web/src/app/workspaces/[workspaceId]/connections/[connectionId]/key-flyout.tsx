"use client";

import { useRef, type FormEvent, type ReactNode, type RefObject } from "react";

import { Button } from "@netrics/ui/components/button";

import { GuardedFlyout } from "@/components/guarded-flyout";
import { useConfirmation } from "@/components/confirm-dialog";
import { useT } from "@/lib/i18n/client";

/**
 * The flyout of a key form on a connection's Settings (plan Task 17): the
 * signed key, the temporary Admin key and the reviews key. One form, its
 * submit as the footer's primary button and Cancel beside it. While a key
 * is typed it is unsaved work: a link or the palette asks
 * (GuardedFlyout), and Cancel, Escape, the backdrop or the close button
 * ask before the key is dropped; while a request runs it does not close
 * at all. The form takes its name from the dialog. The key lives only in
 * the caller's
 * state: on close the caller empties it (`onClose`).
 */
export function KeyFlyout({
  open,
  title,
  description,
  formId,
  dirty,
  pending,
  submitLabel,
  footer,
  returnFocusTo,
  onClose,
  onSubmit,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  /** The form's id (the footer's submit button names it). */
  formId: string;
  /** A key or a value is typed: closing asks first. */
  dirty: boolean;
  pending: boolean;
  submitLabel: string;
  /** Other footer actions in place of Cancel and submit (an offer). */
  footer?: ReactNode;
  returnFocusTo: RefObject<HTMLElement | null>;
  /** Closes the flyout and forgets what was typed. */
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  const t = useT("connections.keyPanel");
  const common = useT("common");
  const confirm = useConfirmation();
  const asking = useRef(false);

  async function askToDiscard() {
    if (asking.current || pending) return;
    asking.current = true;
    const discard = await confirm.ask({
      title: t("discardTitle"),
      text: t("discardText"),
      confirm: t("discard"),
      cancel: t("keepEditing"),
      destructive: true,
    });
    asking.current = false;
    if (discard) onClose();
  }

  // While the key is checked nothing closes (Escape, the backdrop, ×):
  // the answer belongs to the form it was sent from.
  const close = () =>
    pending ? undefined : dirty ? void askToDiscard() : onClose();

  return (
    <>
      <GuardedFlyout
        open={open}
        // The Flyout closes this way only when nothing is unsaved, or
        // after Leave at browser Back (GuardedFlyout): no second question.
        onOpenChange={(next) =>
          next ? undefined : pending ? undefined : onClose()
        }
        title={title}
        {...(description ? { description } : {})}
        closeLabel={common("close")}
        dirty={dirty}
        onDiscardRequest={() => void askToDiscard()}
        returnFocusTo={returnFocusTo}
        footer={
          footer ?? (
            <>
              <Button variant="secondary" disabled={pending} onClick={close}>
                {common("cancel")}
              </Button>
              <Button type="submit" form={formId} loading={pending}>
                {submitLabel}
              </Button>
            </>
          )
        }
      >
        <form
          id={formId}
          className="flex min-w-0 flex-col gap-5"
          onSubmit={onSubmit}
          noValidate
        >
          {children}
        </form>
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}
