"use client";

import { Button } from "@netrics/ui/components/button";
import type { ReactElement } from "react";

import { useT } from "@/lib/i18n/client";
import type { PinStatus as PinState } from "@/lib/use-preparation-versions";

import { useListWords } from "../../../shared/use-option-list";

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
}: {
  pin: PinState;
  /** The pinned version's number. */
  version: number | undefined;
  /** Reads the versions again. */
  onRetry: () => void;
}): ReactElement | null {
  const t = useT("data.dashboard");
  const words = useListWords();
  if (pin === "loading")
    return (
      <p role="status" className="m-0 text-[13px] leading-5 text-ink-muted">
        {t("table.pinLoading", { version: version! })}
      </p>
    );
  if (pin !== "failed") return null;
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <p role="alert" className="m-0 text-[13px] leading-5 text-bad">
        {t("table.pinFailed", { version: version! })}
      </p>
      <Button size="small" variant="secondary" onClick={onRetry}>
        {words("versions").retry}
      </Button>
    </div>
  );
}
