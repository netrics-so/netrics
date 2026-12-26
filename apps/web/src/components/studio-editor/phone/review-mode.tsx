"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@netrics/ui/components/button";
import { DeviceFrame } from "@netrics/ui/components/device-frame";
import { Field } from "@netrics/ui/components/field";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { Icon } from "@netrics/ui/components/icon";
import {
  IconButton,
  iconButtonClasses,
} from "@netrics/ui/components/icon-button";
import { Select } from "@netrics/ui/components/select";
import { SlideThumbnail } from "@netrics/ui/components/slide-thumbnail";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Tooltip } from "@netrics/ui/components/tooltip";
import { Truncate } from "@netrics/ui/components/truncate";
import { cn } from "@netrics/ui/lib/cn";

import { dashboardHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { slideDrawing } from "@/lib/screens";
import { deviceOf, type PreviewTarget } from "@/lib/studio-formats";
import { slideTitle } from "@/lib/studio-widgets";
import { useElementSize } from "@/lib/use-screen";

import { CHIP, useBarState } from "../bar/studio-bar";
import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import { useRowLabel } from "../rail/slide-row";
import type { UnsavedChip } from "../session/use-unsaved-work";
import { useReviewMode } from "../session/use-review-mode";
import {
  DeviceScreen,
  PreviewScreen,
  draftSlidePages,
  orientationOf,
} from "../stage/format-preview";
import { useTargetName } from "../stage/format-tabs";
import { StudioFilterBar } from "../stage/studio-filter-bar";
import { slideTargetId } from "../studio-targets";
import { SlideSheet } from "./slide-sheet";

/*
 * The Studio's review mode (spec "Phone, below 720 px: review mode"; web
 * UI redesign, stage 5, Task 20): below 720 px wide or 540 px high the
 * same address shows the dashboard to preview, rename and set up slides,
 * in one column: the bar, the note, the banner, the filter bar, the
 * format and its page, the read-only preview and the slides, each with
 * "Edit slide n" for the slide sheet. Nothing is laid out here: no
 * widget is added, moved, resized or deleted, no slide added, removed or
 * reordered (the note says so once). It works on the Studio's own draft,
 * history and session, so Save, Undo and the leave guard are the editor's.
 */

/** Review mode's bar (56 px, sticky): Back, the name, the state, Save while dirty, More. */
function ReviewBar({ chip }: { chip: UnsavedChip }) {
  const t = useT("studio.bar");
  const editor = useT("studio.editor");
  const common = useT("common");
  const words = useT("studio.review");
  const { workspaceId, dashboardId, can } = useStudio();
  const model = useStudioModelContext();
  const {
    state,
    draft,
    session,
    heading,
    dispatch,
    dirty,
    setPlaying,
    setAssigning,
  } = model;
  const review = useReviewMode();
  const {
    chipText,
    saveReason,
    showOnScreens,
    playable,
    canDiscard,
    discardReason,
    back,
  } = useBarState(chip);
  const saving = session.saving;
  const name = draft.name.trim() || t("untitled");
  // The page's heading while review mode shows: Save's and Play's focus
  // return finds it (the editor's bar is not mounted then).
  const own = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (!review) return;
    const element = own.current;
    heading.current = element;
    return () => {
      if (heading.current === element) heading.current = null;
    };
  });

  return (
    <div
      role="toolbar"
      aria-label={t("label")}
      // The Studio bar's test id once review mode is the one shown: while
      // hydrating, both bars are in the page and the editor's has it.
      data-testid={review ? "studio-bar" : undefined}
      className="sticky top-0 z-2 flex min-h-14 min-w-0 shrink-0 items-center gap-2 border-b border-line bg-surface px-3"
    >
      <Tooltip content={t("back")}>
        <Link
          href={back}
          aria-label={t("back")}
          className={iconButtonClasses("ghost")}
        >
          <Icon name="chevron-left" size={18} />
        </Link>
      </Tooltip>
      <h1
        ref={own}
        tabIndex={-1}
        className="m-0 flex min-w-0 flex-1 text-[15px] leading-6 font-semibold tracking-[-0.005em] text-ink outline-none"
      >
        <Truncate>{name}</Truncate>
      </h1>
      {/* The state as its dot (or spinner), the words in its name. */}
      <Tooltip content={chipText}>
        <StatusChip
          tone={CHIP[chip].tone}
          busy={CHIP[chip].busy}
          aria-live="polite"
          className="shrink-0"
        >
          <span className="sr-only">{chipText}</span>
        </StatusChip>
      </Tooltip>
      {dirty ? (
        <Button
          size="small"
          onClick={() => void session.save()}
          disabled={saveReason !== null}
          disabledReason={saveReason ?? undefined}
          className="shrink-0"
        >
          {common("save")}
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<IconButton variant="ghost" icon="more" label={t("more")} />}
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            icon="play"
            disabled={!playable}
            disabledReason={words("noSlideToPlay")}
            onClick={() => setPlaying(true)}
          >
            {editor("play")}
          </DropdownMenuItem>
          <DropdownMenuItem
            icon="screen"
            disabled={!can.manageDevices}
            disabledReason={t("noScreensRole")}
            onClick={() => setAssigning(true)}
          >
            {showOnScreens}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            icon="undo"
            disabled={state.past.length === 0 || saving}
            disabledReason={saving ? common("saving") : words("nothingToUndo")}
            onClick={() => dispatch({ type: "undo" })}
          >
            {editor("undo")}
          </DropdownMenuItem>
          <DropdownMenuItem
            icon="redo"
            disabled={state.future.length === 0 || saving}
            disabledReason={saving ? common("saving") : words("nothingToRedo")}
            onClick={() => dispatch({ type: "redo" })}
          >
            {editor("redo")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            tone="danger"
            icon="reset"
            disabled={!canDiscard}
            disabledReason={discardReason}
            onClick={() => void session.discard()}
          >
            {t("discard")}
          </DropdownMenuItem>
          <DropdownMenuItem
            icon="external-link"
            render={<Link href={dashboardHref(workspaceId, dashboardId)} />}
          >
            {t("openPage")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/**
 * The format to preview ("Format": TV, Portrait, …, Phone, the scroll
 * view) and, when the slide fills several pages of it, a page stepper.
 */
function FormatChoice() {
  const t = useT("studio.review");
  const stage = useT("studio.stage");
  const nameOf = useTargetName();
  const { slide, previewContext, format } = useStudioModelContext();
  const { formatView, formatDispatch, statuses, selectTarget, announceTarget } =
    format;
  const target = formatView.target;
  const pages =
    slide && target !== "scroll"
      ? draftSlidePages(previewContext, slide.id, target).length
      : 1;
  const page = Math.min(formatView.page, pages - 1);
  const step = (next: number) => {
    formatDispatch({ type: "page", page: next });
    announceTarget(target, next);
  };
  return (
    <div className="flex min-w-0 items-end gap-2">
      <Field label={t("format")} className="min-w-0 flex-1">
        <Select
          options={statuses.map((status) => ({
            value: status.target,
            label: nameOf(status.target).name,
          }))}
          value={target}
          onValueChange={(value) => selectTarget(value as PreviewTarget)}
        />
      </Field>
      {pages > 1 ? (
        <div className="flex h-10 shrink-0 items-center gap-1 text-sm text-ink-muted">
          <IconButton
            icon="chevron-left"
            variant="ghost"
            label={stage("previousPage")}
            disabled={page === 0}
            disabledReason={stage("firstPage")}
            onClick={() => step(page - 1)}
          />
          <span className="tabular-nums whitespace-nowrap">
            {stage("page", { page: page + 1, pages })}
          </span>
          <IconButton
            icon="chevron-right"
            variant="ghost"
            label={stage("nextPage")}
            disabled={page === pages - 1}
            disabledReason={stage("lastPage")}
            onClick={() => step(page + 1)}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The selected slide in the chosen format, read-only, fitted to the
 * column's width (its screen without a bezel), or the scroll view.
 */
function ReviewPreview() {
  const t = useT("studio.review");
  const { slide, previewContext, format } = useStudioModelContext();
  const target = format.formatView.target;
  const device = deviceOf(format.formatView, target);
  const room = useRef<HTMLDivElement>(null);
  const available = useElementSize(room);
  const pages =
    slide && target !== "scroll"
      ? draftSlidePages(previewContext, slide.id, target).length
      : 1;
  const page = Math.min(format.formatView.page, pages - 1);
  return (
    <figure aria-label={t("preview")} className="m-0 min-w-0">
      <div
        ref={room}
        // The device's shape at the column's width; a tall one (a
        // portrait TV, the scroll view) at most most of the window high.
        style={{
          aspectRatio: `${device.screen.width} / ${device.screen.height}`,
        }}
        className="mx-auto flex max-h-[70dvh] w-full items-center justify-center overflow-hidden"
      >
        {slide && available ? (
          <DeviceFrame
            kind={device.kind}
            orientation={orientationOf(device)}
            frame="none"
          >
            <DeviceScreen
              device={device}
              available={available}
              scroll={target === "scroll"}
            >
              <PreviewScreen
                context={previewContext}
                target={target}
                device={device}
                slideId={slide.id}
                page={page}
              />
            </DeviceScreen>
          </DeviceFrame>
        ) : null}
      </div>
    </figure>
  );
}

/**
 * The slides, one row each: a press selects the slide for the preview,
 * "Edit slide n" opens its sheet. No add button, no menu, no reorder.
 */
function ReviewSlides({
  onEdit,
}: {
  onEdit: (slideId: string, button: HTMLElement) => void;
}) {
  const t = useT("studio.review");
  const rail = useT("studio.rail");
  const locale = useLocale();
  const review = useReviewMode();
  const label = useRowLabel();
  const {
    draft,
    slide: selected,
    primaryFormat,
    theme,
    dispatch,
    slidesWithProblems,
    unreadable,
  } = useStudioModelContext();
  const { tokens } = theme;
  const colors = {
    background: tokens.background,
    surface: tokens.surface,
    border: tokens.border,
    accent: tokens.accent,
  };
  const defaultSeconds = draft.settings.defaultSlideSeconds;
  return (
    <ol
      aria-label={t("slides")}
      className="m-0 flex list-none flex-col gap-1 p-0"
    >
      {draft.slides.map((slide, index) => {
        const seconds = slide.durationSeconds ?? defaultSeconds;
        const problems = slidesWithProblems.has(slide.id);
        const cutOff = unreadable.perSlide.get(slide.id) ?? 0;
        return (
          <li key={slide.id} className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              // A problem's link leads to its slide's row (only once the
              // editor's rail, which has the same id, is gone).
              id={review ? slideTargetId(slide.id) : undefined}
              aria-current={slide.id === selected?.id ? "true" : undefined}
              aria-label={label({
                slide,
                index,
                count: draft.slides.length,
                seconds,
                problems,
                cutOff,
              })}
              onClick={() =>
                dispatch({ type: "selectSlide", slideId: slide.id })
              }
              className={cn(
                "flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-small p-1.5 text-start text-ink outline-none",
                "hover:bg-fill focus-visible:focus-ring aria-[current]:bg-subtle",
              )}
            >
              <span className="w-20 shrink-0">
                <SlideThumbnail
                  {...slideDrawing(primaryFormat, colors, slide.widgets)}
                />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex min-w-0 gap-1 text-sm leading-5 font-medium">
                  <span className="shrink-0 text-ink-muted tabular-nums">
                    {index + 1}
                  </span>
                  <Truncate>{slideTitle(slide, index, locale)}</Truncate>
                </span>
                <span className="flex flex-wrap items-center gap-1 text-xs leading-4 text-ink-muted">
                  <span className="me-0.5 tabular-nums">
                    {rail("seconds", { seconds })}
                  </span>
                  {slide.enabled ? null : (
                    <StatusChip tone="neutral">{rail("hidden")}</StatusChip>
                  )}
                  {problems ? (
                    <StatusChip tone="warning">{rail("check")}</StatusChip>
                  ) : null}
                  {cutOff > 0 ? (
                    <StatusChip tone="warning">
                      {rail("cutOff", { count: cutOff })}
                    </StatusChip>
                  ) : null}
                </span>
              </span>
            </button>
            <IconButton
              variant="ghost"
              icon="pencil"
              label={t("editSlide", { number: index + 1 })}
              onClick={(event) => onEdit(slide.id, event.currentTarget)}
            />
          </li>
        );
      })}
    </ol>
  );
}

export function ReviewMode({
  chip,
  banner,
  className,
}: {
  chip: UnsavedChip;
  /** The Studio's one banner (its slot under the note). */
  banner: ReactNode;
  className?: string;
}) {
  const t = useT("studio.review");
  const { dispatch } = useStudioModelContext();
  const [sheet, setSheet] = useState<{ slideId: string | null; open: boolean }>(
    { slideId: null, open: false },
  );
  const opener = useRef<HTMLElement | null>(null);
  return (
    <div
      data-slot="studio-review"
      className={cn(
        "min-h-0 w-full flex-1 flex-col overflow-auto overscroll-contain bg-background",
        className,
      )}
    >
      <ReviewBar chip={chip} />
      <div className="flex min-w-0 flex-col gap-4 px-4 pt-3 pb-6">
        <p className="m-0 flex min-w-0 items-start gap-2 text-[13px] leading-5 text-ink-muted">
          <span className="flex h-5 shrink-0 items-center">
            <Icon name="info" size={16} />
          </span>
          <span className="min-w-0">{t("note")}</span>
        </p>
        {banner}
        <StudioFilterBar />
        <FormatChoice />
        <ReviewPreview />
        <ReviewSlides
          onEdit={(slideId, button) => {
            opener.current = button;
            // The slide edited is the one previewed (as the rail selects).
            dispatch({ type: "selectSlide", slideId });
            setSheet({ slideId, open: true });
          }}
        />
      </div>
      <SlideSheet
        slideId={sheet.slideId}
        open={sheet.open}
        onClose={() => setSheet((last) => ({ ...last, open: false }))}
        returnFocusTo={opener}
      />
    </div>
  );
}
