"use client";

import { Button } from "@netrics/ui/components/button";
import { IconButton } from "@netrics/ui/components/icon-button";
import Link from "next/link";
import { useState } from "react";

import { useT } from "@/lib/i18n/client";

import { GalleryState } from "../section";

/*
 * Controls disabled with a reason, each with an action that writes into
 * a log (visually hidden, so the snapshots do not change): a journey can
 * tell that a tap, click or key showed the reason and ran nothing.
 */
export function DisabledReasonStates() {
  const t = useT("gallery.buttons");
  const s = useT("gallery.states");
  const [last, setLast] = useState<string | null>(null);
  const run = (action: string) => () => setLast(action);
  return (
    <div
      className="flex flex-wrap items-start gap-x-4 gap-y-3"
      data-testid="gallery-disabled-reason"
    >
      <GalleryState caption={s("disabledReason")}>
        <Button
          variant="danger"
          icon="trash"
          disabled
          disabledReason={t("ownersOnly")}
          onClick={run(t("danger"))}
          data-testid="gallery-disabled-reason-button"
        >
          {t("danger")}
        </Button>
      </GalleryState>
      <GalleryState caption={s("disabledReason")}>
        <IconButton
          icon="trash"
          label={t("danger")}
          disabled
          disabledReason={t("ownersOnly")}
          onClick={run(t("danger"))}
        />
      </GalleryState>
      <GalleryState caption={s("disabledReason")}>
        <Button
          asChild
          variant="secondary"
          icon="settings"
          disabled
          disabledReason={t("adminsOnly")}
        >
          <Link href="/gallery">{t("restricted")}</Link>
        </Button>
      </GalleryState>
      <p className="sr-only" data-testid="gallery-disabled-reason-log">
        {last ? t("lastAction", { action: last }) : t("noAction")}
      </p>
    </div>
  );
}
