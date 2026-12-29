"use client";

import { Button } from "@netrics/ui/components/button";
import { IssueList } from "@netrics/ui/components/issue-list";
import type { ScreenFormat } from "@netrics/domain";

import { useConfirmation } from "@/components/confirm-dialog";
import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioDocument } from "@/lib/studio-document";
import { formatRatio } from "@/lib/studio-formats";
import type { RebaseBlocker } from "@/lib/studio-layouts";
import { slideTitle } from "@/lib/studio-widgets";

import { slideTargetId } from "../shared/studio-targets";

type Blockers = ReadonlyArray<{ slideId: string; reason: RebaseBlocker }>;

/** Each blocker in words: "Slide 2 has widgets that do not fit." */
function useBlockerTexts(
  document: StudioDocument,
  blockers: Blockers,
): Array<{ slideId: string; text: string }> {
  const t = useT("studio.formats");
  const locale = useLocale();
  return blockers.map((blocker) => {
    const index = document.slides.findIndex(
      (slide) => slide.id === blocker.slideId,
    );
    const slide = document.slides[index];
    const title = slide ? slideTitle(slide, index, locale) : "";
    return {
      slideId: blocker.slideId,
      text:
        blocker.reason === "overflow"
          ? t("blockedOverflow", { slide: title })
          : t("blockedHidden", { slide: title }),
    };
  });
}

/**
 * "Make primary" in the stage head (ADR 0017 section 4; web UI redesign,
 * stage 5; spec "Custom formats"): asks ("Make 9:16 the primary
 * format?") and saves. While a slide continues on more pages or hides
 * widgets in that format (the server refuses those too) it is disabled
 * with the rule and the number of blocked slides as its reason, still
 * focusable; `MakePrimaryBlockers` names them under the picture. While
 * a save cannot start (a save or a check runs, no network) it is
 * disabled with Save's reason: it never asks, then does nothing.
 */
export function MakePrimaryButton({
  format,
  primaryFormat,
  document,
  blockers,
  saveReason,
  onMake,
}: {
  format: ScreenFormat;
  primaryFormat: ScreenFormat;
  document: StudioDocument;
  blockers: Blockers;
  /** Why a save cannot start now (`useSaveReason`), or null. */
  saveReason: string | null;
  onMake: () => void;
}) {
  const t = useT("studio.formats");
  const common = useT("common");
  const confirmation = useConfirmation();
  const texts = useBlockerTexts(document, blockers);
  const ratio = formatRatio(format);
  const blocked = texts.length > 0;
  return (
    <>
      <Button
        variant="ghost"
        size="small"
        disabled={saveReason !== null || blocked}
        // Blocked: the rule and how many slides break it (the list in the
        // picture names them); else why a save cannot start now.
        disabledReason={
          blocked
            ? `${t("makePrimaryBlocked", { ratio })} ${t("blockedCount", {
                count: texts.length,
              })}`
            : (saveReason ?? undefined)
        }
        onClick={async () => {
          const confirmed = await confirmation.ask({
            title: t("makePrimaryConfirm", { ratio }),
            text: t("makePrimaryConfirmText", {
              ratio,
              primary: formatRatio(primaryFormat),
            }),
            confirm: t("makePrimary"),
            cancel: common("cancel"),
          });
          if (confirmed) onMake();
        }}
      >
        {t("makePrimary")}
      </Button>
      {confirmation.dialog}
    </>
  );
}

/**
 * Why a format cannot be made primary, under its picture (in the panel's
 * scroll, so the device or the canvas keeps its room): the
 * package's `IssueList` naming each slide (an item leads to the slide's
 * row in the rail), and "Move overflow to new slides" when a slide that
 * continues on more pages is among them (#298; it can be undone).
 * Nothing while nothing blocks.
 */
export function MakePrimaryBlockers({
  format,
  document,
  blockers,
  disabled,
  onMoveOverflow,
  onShowSlide,
}: {
  format: ScreenFormat;
  document: StudioDocument;
  blockers: Blockers;
  /** A save runs. */
  disabled: boolean;
  /** Splits the slides that continue on more pages. */
  onMoveOverflow: () => void;
  /** Selects a slide an item names (the focus then goes to its row). */
  onShowSlide: (slideId: string) => void;
}) {
  const t = useT("studio.formats");
  const common = useT("common");
  const texts = useBlockerTexts(document, blockers);
  if (texts.length === 0) return null;
  const ratio = formatRatio(format);
  const overflow = blockers.some((blocker) => blocker.reason === "overflow");
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <IssueList
        title={t("makePrimaryBlocked", { ratio })}
        items={texts.map((entry) => ({
          id: entry.slideId,
          label: entry.text,
          target: slideTargetId(entry.slideId),
        }))}
        onReveal={(target) => {
          const entry = texts.find(
            (item) => slideTargetId(item.slideId) === target,
          );
          if (entry) onShowSlide(entry.slideId);
        }}
      />
      {overflow ? (
        <span className="w-fit">
          <Button
            variant="secondary"
            size="small"
            disabled={disabled}
            disabledReason={common("saving")}
            description={t("moveOverflowHelp", { ratio })}
            onClick={onMoveOverflow}
          >
            {t("moveOverflow")}
          </Button>
        </span>
      ) : null}
    </div>
  );
}
