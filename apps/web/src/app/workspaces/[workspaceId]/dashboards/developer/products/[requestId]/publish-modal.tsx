"use client";

import { Button } from "@netrics/ui/components/button";
import { Heading } from "@netrics/ui/components/heading";
import { Modal } from "@netrics/ui/components/modal";
import type { RefObject } from "react";

import { ImpactList } from "@/components/page/publish-impact";
import { useT } from "@/lib/i18n/client";
import { usePressGate } from "@/lib/press-gate";

import type { ReadyInstall } from "./use-products";

/*
 * The products page's one publish question (spec "A Developer
 * Portfolio's products"; "Decided in the owner's name": it asks once, for
 * all installs together, as the old page did). Every install whose update
 * a change prepared is listed with what publishing changes (its
 * ImpactList, read with the drafts), and one button publishes all of
 * them. Built on Modal and ImpactList: the impact is already in the run's
 * result, so not on usePublishImpact, which loads one impact and asks
 * about one thing.
 *
 * It opens on its own once a change's updates are prepared, so a press
 * left over from what came before (the second click of a double click on
 * the flyout's Save) must not publish: the button counts a pointer press
 * only once the question has been shown a moment (usePressGate).
 */
export function PublishModal({
  open,
  installs,
  publishing,
  canSwap,
  returnFocusTo,
  onPublish,
  onOpenChange,
}: {
  open: boolean;
  installs: readonly ReadyInstall[];
  /** Publishing runs: the button does nothing more. */
  publishing: boolean;
  /** dashboards:update and devices:manage: publishing switches screens. */
  canSwap: boolean;
  returnFocusTo?: RefObject<HTMLElement | null>;
  onPublish: () => void;
  /** Closed: Not now, Escape or the close button. */
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT("developerProducts.publish");
  const gate = usePressGate(open);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={canSwap ? t("title") : t("titleNoSwap")}
      description={t("description", { count: installs.length })}
      {...(returnFocusTo ? { returnFocusTo } : {})}
      data-testid="products-publish"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t("later")}
          </Button>
          <Button
            variant="primary"
            {...gate.buttonProps}
            loading={publishing}
            onClick={(event) => {
              if (!gate.accept(event) || publishing) return;
              onPublish();
            }}
          >
            {canSwap ? t("confirm") : t("confirmNoSwap")}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-6">
        {installs.map((install) => (
          <section
            key={install.requestId}
            aria-label={install.name}
            className="flex min-w-0 flex-col gap-3"
          >
            <Heading level={3}>{install.name}</Heading>
            {install.impact ? (
              <ImpactList
                impact={install.impact}
                changedWidgetIds={new Set(install.changedWidgetIds)}
              />
            ) : (
              <p className="m-0 text-ink-muted">{t("nothing")}</p>
            )}
          </section>
        ))}
      </div>
    </Modal>
  );
}
