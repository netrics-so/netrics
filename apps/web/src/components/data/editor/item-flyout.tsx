"use client";
import {
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Button } from "@netrics/ui/components/button";
import { useConfirmation } from "@/components/confirm-dialog";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { useT } from "@/lib/i18n/client";

/**
 * The flyout of one measure or dimension: its form, the primary action
 * and a quiet Cancel in the footer. With unsaved input, Escape, the
 * close button, Cancel or a press outside ask "Keep editing / Discard"
 * (one question; a link or the palette ask through GuardedFlyout's leave
 * guard instead). On a phone it is the package's bottom sheet.
 */
export function ItemFlyout({
  open,
  title,
  description,
  formId,
  dirty,
  submitLabel,
  onClose,
  onSubmit,
  onDirtyChange,
  returnFocusTo,
  children,
}: {
  open: boolean;
  /** The item's name (it wraps), or "New measure". */
  title: string;
  description: string;
  formId: string;
  dirty: boolean;
  submitLabel: string;
  /** Closes the flyout and forgets what was typed. */
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /**
   * Whether it holds unapplied input, for the editor's leave guard (browser
   * Back and reload ask through the page, once).
   */
  onDirtyChange: (dirty: boolean) => void;
  /** The control that opened it (Flyout's returnFocusTo). */
  returnFocusTo?: RefObject<HTMLElement | null> | undefined;
  children: ReactNode;
}) {
  const t = useT("data");
  const confirm = useConfirmation();
  const asking = useRef(false);
  async function askToDiscard() {
    if (asking.current) return;
    asking.current = true;
    const discard = await confirm.ask({
      title: t("itemFlyout.discardTitle"),
      text: t("itemFlyout.discardText"),
      confirm: t("itemFlyout.discard"),
      cancel: t("itemFlyout.keepEditing"),
      destructive: true,
    });
    asking.current = false;
    if (discard) onClose();
  }
  const close = () => (dirty ? void askToDiscard() : onClose());
  const unsaved = open && dirty;
  useEffect(() => {
    onDirtyChange(unsaved);
  }, [unsaved, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  return (
    <>
      <GuardedFlyout
        open={open}
        // The Flyout closes this way only when nothing is unsaved, or
        // after Leave at browser Back (GuardedFlyout): no second question.
        onOpenChange={(next) => (next ? undefined : onClose())}
        title={title}
        description={description}
        closeLabel={t("close")}
        dirty={dirty}
        onDiscardRequest={() => void askToDiscard()}
        {...(returnFocusTo ? { returnFocusTo } : {})}
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              {t("cancel")}
            </Button>
            <Button type="submit" form={formId}>
              {submitLabel}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          noValidate
          className="flex min-w-0 flex-col gap-5"
          onSubmit={onSubmit}
        >
          {children}
        </form>
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}
