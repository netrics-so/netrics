"use client";

import { Button } from "@netrics/ui/components/button";
import { IconButton } from "@netrics/ui/components/icon-button";
import Link from "next/link";
import { useState } from "react";

import { useT } from "@/lib/i18n/client";

import { GalleryGroup, GalleryState } from "../section";

/*
 * The buttons' states, and controls disabled with a reason. Each control
 * with an action writes it into one log (visually hidden, so the
 * snapshots do not change): the enabled Save proves the log updates, so
 * a journey can tell that a tap, click or key on a control disabled with
 * a reason showed the reason and ran nothing.
 */
export function ButtonStates() {
  const t = useT("gallery.buttons");
  const s = useT("gallery.states");
  const [last, setLast] = useState<string | null>(null);
  const run = (action: string) => () => setLast(action);
  return (
    <>
      <GalleryGroup label={t("states")}>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <GalleryState caption={s("focused")}>
            <Button
              data-force-focus
              onClick={run(t("save"))}
              data-testid="gallery-states-save"
              shortcut="⌘S"
            >
              {t("save")}
            </Button>
          </GalleryState>
          <GalleryState caption={s("focused")}>
            {/* With a description: a tooltip on hover and focus, and
                read as its description (hidden, so no picture changes). */}
            <Button
              variant="secondary"
              data-force-focus
              description={t("docs")}
            >
              {t("secondary")}
            </Button>
          </GalleryState>
          <GalleryState caption={s("disabled")}>
            <Button disabled>{t("save")}</Button>
          </GalleryState>
          <GalleryState caption={s("disabled")}>
            <Button variant="secondary" disabled>
              {t("secondary")}
            </Button>
          </GalleryState>
          <GalleryState caption={s("loading")}>
            <Button loading>{t("save")}</Button>
          </GalleryState>
          <GalleryState caption={s("loading")}>
            <Button variant="secondary" size="small" loading>
              {t("save")}
            </Button>
          </GalleryState>
          {/* The ghost danger tone (a row's Remove): its focus ring and
              its disabled look. */}
          <GalleryState caption={s("focused")}>
            <Button variant="ghost" tone="danger" icon="trash" data-force-focus>
              {t("ghostDanger")}
            </Button>
          </GalleryState>
          <GalleryState caption={s("disabled")}>
            <Button variant="ghost" tone="danger" icon="trash" disabled>
              {t("ghostDanger")}
            </Button>
          </GalleryState>
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("disabledReason")}>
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
      </GalleryGroup>
    </>
  );
}
