"use client";

import { Button } from "@netrics/ui/components/button";
import { InlineMessage } from "@netrics/ui/components/inline-message";
import { focusables } from "@netrics/ui/lib/focusable";
import { useEffect, useRef, type ReactElement } from "react";

import { useT } from "@/lib/i18n/client";
import type { PinStatus as PinState } from "@/lib/use-preparation-versions";

import { useUnfinishedItems } from "../../../session/use-held";
import type { InspectorTab } from "../../../session/unfinished-texts";
import { useListWords } from "../../../shared/use-option-list";

/**
 * The fields of `widgetId` on `tab` that a held text leads to: while the
 * pinned version's fields load or failed, they are not there, and the
 * status stands in for them (`PinStatus`'s `standsFor`).
 */
export function useHeldFieldIds(widgetId: string, tab: InspectorTab): string[] {
  return useUnfinishedItems()
    .filter((item) => item.widgetId === widgetId && item.tab === tab)
    .flatMap((item) => (item.fieldId ? [item.fieldId] : []));
}

/**
 * Why nothing that depends on a pinned version's fields is offered (#947):
 * they are loading, or could not be loaded (with "Try again: versions",
 * named so it is told apart from another retry in sight). Nothing while
 * the pin is resolved or there is none.
 */
export function PinStatus({
  pin,
  version,
  onRetry,
  standsFor,
}: {
  pin: PinState;
  /** The pinned version's number. */
  version: number | undefined;
  /** Reads the versions again. */
  onRetry: () => void;
  /**
   * The ids of fields hidden while the fields are unknown that a link
   * (a held text's issue) may lead to: the link finds the status instead,
   * and the focus goes to "Try again: versions", or while they load to
   * the status itself, not nowhere.
   */
  standsFor?: readonly string[];
}): ReactElement | null {
  const t = useT("data.dashboard");
  const words = useListWords();
  const status = useRef<HTMLDivElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  // "Try again: versions" pressed with the focus on it: the button goes
  // while the versions load, and the status with it once they did. The
  // focus is not left to fall to the page: it stays on the status while
  // they load, then goes to the first control in the status's place.
  const retried = useRef<{ parent: Element; before: Element | null } | null>(
    null,
  );
  useEffect(() => {
    const place = retried.current;
    if (!place) return;
    const active = document.activeElement;
    const lost = !active || active === document.body;
    if (pin === "loading") {
      if (lost) status.current?.focus();
      return;
    }
    if (pin === "failed") {
      if (lost || active === status.current) retry.current?.focus();
      retried.current = null;
      return;
    }
    retried.current = null;
    if (lost) focusInPlace(place);
  }, [pin]);
  useEffect(
    () => () => {
      const place = retried.current;
      if (!place) return;
      retried.current = null;
      // A passive effect's cleanup: what took its place is in the page.
      const active = document.activeElement;
      if (!active || active === document.body) focusInPlace(place);
    },
    [],
  );
  if (pin !== "loading" && pin !== "failed") return null;
  // Stand-ins under the hidden fields' ids: a link that focuses one is
  // passed on to Try again, or to the status.
  const standIns = (standsFor ?? []).map((id) => (
    <span
      key={id}
      id={id}
      tabIndex={-1}
      className="sr-only"
      onFocus={() => (retry.current ?? status.current)?.focus()}
    />
  ));
  if (pin === "loading")
    return (
      <div
        ref={status}
        tabIndex={-1}
        className="min-w-0 outline-none focus-visible:focus-ring"
      >
        {standIns}
        <InlineMessage tone="muted" live="status">
          {t("table.pinLoading", { version: version! })}
        </InlineMessage>
      </div>
    );
  return (
    <div
      ref={status}
      tabIndex={-1}
      className="flex min-w-0 flex-col items-start gap-2 outline-none focus-visible:focus-ring"
    >
      {standIns}
      <InlineMessage tone="bad" live="alert">
        {t("table.pinFailed", { version: version! })}
      </InlineMessage>
      <Button
        ref={retry}
        size="small"
        variant="secondary"
        onClick={() => {
          const here = status.current;
          if (here?.parentElement && document.activeElement === retry.current)
            retried.current = {
              parent: here.parentElement,
              before: here.previousElementSibling,
            };
          onRetry();
        }}
      >
        {words("versions").retry}
      </Button>
    </div>
  );
}

/**
 * The first control where the status was: after the element before it in
 * its parent (the parent's first one when nothing was before it).
 */
function focusInPlace(place: { parent: Element; before: Element | null }) {
  if (!place.parent.isConnected) return;
  const after = (element: HTMLElement) =>
    place.before === null ||
    !place.before.isConnected ||
    (Boolean(
      place.before.compareDocumentPosition(element) &
      Node.DOCUMENT_POSITION_FOLLOWING,
    ) &&
      !place.before.contains(element));
  focusables(place.parent).find(after)?.focus();
}
