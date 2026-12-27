"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@netrics/ui/components/button";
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
import { Popover, PopoverContent } from "@netrics/ui/components/popover";
import { useStageFrameLayout } from "@netrics/ui/components/stage-frame";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";
import { Tooltip } from "@netrics/ui/components/tooltip";
import { Truncate } from "@netrics/ui/components/truncate";
import { BREAKPOINTS } from "@netrics/ui/lib/breakpoints";

import { ShowOnScreensFlyout } from "@/components/build/show-on-screens-flyout";
import { workspacePath } from "@/lib/app-nav";
import { useT } from "@/lib/i18n/client";

import { useStudio } from "../context/studio-context";
import { PlayMode } from "../play/play-mode";
import type { UnsavedChip } from "../session/use-unsaved-work";
import { FormatAttention } from "./format-attention";
import { LiveIndicator, useLiveLine } from "./live-indicator";
import { ShortcutList, useKeys } from "../shared/shortcut-list";

/** Whether the window is at least `wide` (1,280 px): the live chip shows. */
function wideWindow(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia(`(min-width: ${BREAKPOINTS.wide}px)`).matches
  );
}

/**
 * More's first item below 1,280 px, where the bar has no live chip: the
 * line, not interactive. Rendered only while the menu is open, so the
 * window's width is read then.
 */
function LiveMenuLine({ text, separate }: { text: string; separate: boolean }) {
  if (wideWindow()) return null;
  return (
    <>
      <DropdownMenuItem disabled icon="screen">
        {text}
      </DropdownMenuItem>
      {separate ? <DropdownMenuSeparator /> : null}
    </>
  );
}

/**
 * More's first items below 1,280 px when the devices read failed: the
 * load error, and "Try again", which reads them again.
 */
function ScreensUnknownItems({
  text,
  retry,
  retryText,
  separate,
}: {
  text: string;
  retry: () => void;
  retryText: string;
  separate: boolean;
}) {
  if (wideWindow()) return null;
  return (
    <>
      <DropdownMenuItem disabled icon="screen">
        {text}
      </DropdownMenuItem>
      <DropdownMenuItem icon="reset" onClick={retry}>
        {retryText}
      </DropdownMenuItem>
      {separate ? <DropdownMenuSeparator /> : null}
    </>
  );
}

/** What the state chip says and how (spec "The top bar", item 4). */
export const CHIP: Record<UnsavedChip, { tone: StatusTone; busy: boolean }> = {
  saved: { tone: "neutral", busy: false },
  unsaved: { tone: "warning", busy: false },
  saving: { tone: "neutral", busy: true },
  checking: { tone: "neutral", busy: true },
  offline: { tone: "error", busy: false },
};

/**
 * What the bar and review mode's bar both say: the state chip's
 * words, why Save, Discard changes or Play cannot act, Show on screens'
 * name with its count, and where Back leads.
 */
export function useBarState(chip: UnsavedChip) {
  const t = useT("studio.bar");
  const editor = useT("studio.editor");
  const common = useT("common");
  const { workspaceId, session, dirty, liveScreens, slide } = useStudio();
  const saving = session.saving;
  const chipText = {
    saved: t("saved"),
    unsaved: t("unsaved"),
    saving: common("saving"),
    checking: t("checking"),
    offline: t("offline"),
  }[chip];
  // Save's reasons (call 8): one at a time, the most pressing first.
  const saveReason = saving
    ? common("saving")
    : session.waiting
      ? t("waiting")
      : chip === "offline"
        ? t("offlineReason")
        : !dirty
          ? t("noChanges")
          : null;
  const assigned = liveScreens?.length ?? 0;
  const showOnScreens =
    assigned > 0
      ? editor("showOnTvsCount", { count: assigned })
      : editor("showOnTvs");
  const discardReason = saving
    ? common("saving")
    : session.waiting
      ? t("waiting")
      : t("nothingToDiscard");
  return {
    chipText,
    saveReason,
    showOnScreens,
    playable: slide !== null && slide !== undefined,
    canDiscard: dirty && !saving && !session.waiting,
    discardReason,
    back: workspacePath(workspaceId, "dashboards"),
  };
}

/**
 * The Studio's top bar (spec "The top bar"), the frame's `bar`: from start
 * to end the rail's toggle (from 1,020 px), Back to the dashboards, the
 * dashboard's name (the page's h1, cut with its whole text as a title),
 * the state chip, the formats to check; then the live indicator (from
 * 1,280 px), Undo and Redo, Play and Show on screens (from 1,020 px),
 * Save, More and the inspector's toggle. Below 1,020 px More holds Play,
 * Show on screens and the live line. Save never leaves the bar.
 */
export function StudioBar({ chip }: { chip: UnsavedChip }) {
  const t = useT("studio.bar");
  const editor = useT("studio.editor");
  const common = useT("common");
  const model = useStudio();
  const {
    workspaceId,
    dashboardId,
    can,
    catalogs,
    state,
    draft,
    liveScreens,
    session,
    heading,
    format,
    dispatch,
    dirty,
    setPlaying,
    setAssigning,
  } = model;
  const { layout } = useStageFrameLayout();
  const compact = layout === "sheet" || layout === "stack";
  const keys = useKeys();
  const more = useRef<HTMLButtonElement>(null);
  const [shortcuts, setShortcuts] = useState(false);
  const live = useLiveLine(liveScreens ?? []);
  // The saved version's slides as the format attention reads them.
  const savedWarnings = state.saved.slideWarnings;
  const savedSlides = useMemo(
    () =>
      [...savedWarnings.values()].map((warnings) => ({
        formatWarnings: [...warnings],
      })),
    [savedWarnings],
  );
  const storeUpdate = catalogs.storeUpdate;
  // The devices read failed: the screens are unknown, said as such (not
  // just no count and no live chip, which reads as "on no screen").
  const devices = can.manageDevices ? catalogs.devices : null;
  const screensUnknown = devices?.loadError ?? null;
  const retryText = useT("workspace.routeStates")("retry");

  const saving = session.saving;
  const name = draft.name.trim() || t("untitled");
  const {
    chipText,
    saveReason,
    showOnScreens,
    playable,
    canDiscard,
    discardReason,
    back,
  } = useBarState(chip);

  const save = (
    <Button
      size="small"
      onClick={() => void session.save()}
      disabled={saveReason !== null}
      disabledReason={saveReason ?? undefined}
      aria-keyshortcuts="Control+S Meta+S"
      shortcut={keys?.save}
      className="shrink-0"
    >
      {common("save")}
    </Button>
  );

  return (
    <div
      role="toolbar"
      aria-label={t("label")}
      data-testid="studio-bar"
      className="flex min-w-0 flex-1 items-center gap-2"
    >
      <IconButton
        variant="ghost"
        icon="panel-start"
        label={model.railCollapsed ? t("showSlides") : t("hideSlides")}
        aria-pressed={!model.railCollapsed}
        onClick={() => model.setRailCollapsed(!model.railCollapsed)}
        className="max-narrow:hidden"
      />
      <Button
        variant="ghost"
        size="small"
        icon="chevron-left"
        asChild
        className="shrink-0 max-narrow:hidden"
      >
        <Link href={back}>{t("back")}</Link>
      </Button>
      <Tooltip content={t("back")}>
        <Link
          href={back}
          aria-label={t("back")}
          className={iconButtonClasses("ghost", "narrow:hidden")}
        >
          <Icon name="chevron-left" size={18} />
        </Link>
      </Tooltip>
      <h1
        ref={heading}
        tabIndex={-1}
        className="m-0 flex min-w-16 shrink text-[15px] leading-6 font-semibold tracking-[-0.005em] text-ink outline-none"
      >
        <Truncate>{name}</Truncate>
      </h1>
      <StatusChip
        tone={CHIP[chip].tone}
        busy={CHIP[chip].busy}
        aria-live="polite"
        className="shrink-0"
      >
        {chipText}
      </StatusChip>
      {/* The saved version's formats (as saved, not the draft's). */}
      {dirty ? null : (
        <FormatAttention
          slides={savedSlides}
          onSelect={(target) => format.selectTarget(target)}
        />
      )}
      <span className="min-w-2 flex-1" />
      {screensUnknown && devices ? (
        <span className="flex min-w-0 shrink items-center gap-1 max-wide:hidden">
          <Tooltip content={screensUnknown}>
            <StatusChip tone="warning">
              {t("screensUnknown")}
              <span className="sr-only">: {screensUnknown}</span>
            </StatusChip>
          </Tooltip>
          <Button variant="ghost" size="small" onClick={devices.retry}>
            {retryText}
          </Button>
        </span>
      ) : liveScreens ? (
        <span className="flex min-w-0 shrink max-wide:hidden">
          <LiveIndicator screens={liveScreens} />
        </span>
      ) : null}
      <IconButton
        variant="ghost"
        icon="undo"
        label={editor("undo")}
        shortcut={keys?.undo}
        aria-keyshortcuts="Control+Z Meta+Z"
        onClick={() => dispatch({ type: "undo" })}
        disabled={state.past.length === 0 || saving}
        disabledReason={saving ? common("saving") : undefined}
      />
      <IconButton
        variant="ghost"
        icon="redo"
        label={editor("redo")}
        shortcut={keys?.redo}
        aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
        onClick={() => dispatch({ type: "redo" })}
        disabled={state.future.length === 0 || saving}
        disabledReason={saving ? common("saving") : undefined}
      />
      {/* Play and Show on screens with their words where the bar has room
          for them beside a long name (from 1,360 px of bar, so a German
          bar at 1,280 px keeps Save and More in view, Review Focus 4);
          narrower, the same buttons as icons with their names as tooltips;
          below 1,020 px of window, in More. */}
      <Button
        variant="secondary"
        size="small"
        icon="play"
        onClick={() => setPlaying(true)}
        disabled={!playable}
        className="shrink-0 max-narrow:hidden @max-[85rem]/stage-bar:hidden"
      >
        {editor("play")}
      </Button>
      <IconButton
        variant="ghost"
        icon="play"
        label={editor("play")}
        onClick={() => setPlaying(true)}
        disabled={!playable}
        className="max-narrow:hidden @min-[85rem]/stage-bar:hidden"
      />
      <Button
        variant="secondary"
        size="small"
        icon="screen"
        onClick={() => setAssigning(true)}
        disabled={!can.manageDevices}
        disabledReason={t("noScreensRole")}
        className="shrink-0 max-narrow:hidden @max-[85rem]/stage-bar:hidden"
      >
        {showOnScreens}
      </Button>
      <IconButton
        variant="ghost"
        icon="screen"
        label={showOnScreens}
        onClick={() => setAssigning(true)}
        disabled={!can.manageDevices}
        disabledReason={t("noScreensRole")}
        className="max-narrow:hidden @min-[85rem]/stage-bar:hidden"
      />
      {save}
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={more}
          render={<IconButton variant="ghost" icon="more" label={t("more")} />}
        />
        <DropdownMenuContent>
          {/* Below 1,280 px the bar has no live chip: its line is More's
              first item. Read when the menu opens (it renders then only). */}
          {screensUnknown && devices ? (
            <ScreensUnknownItems
              text={screensUnknown}
              retry={devices.retry}
              retryText={retryText}
              separate={!compact}
            />
          ) : liveScreens ? (
            <LiveMenuLine text={live.names || live.text} separate={!compact} />
          ) : null}
          {compact ? (
            <>
              <DropdownMenuItem
                icon="play"
                disabled={!playable}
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
            </>
          ) : null}
          <DropdownMenuItem
            tone="danger"
            icon="reset"
            disabled={!canDiscard}
            disabledReason={discardReason}
            onClick={() => void session.discard()}
          >
            {t("discard")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setShortcuts(true)}>
            {t("shortcuts")}
          </DropdownMenuItem>
          <DropdownMenuItem
            icon="external-link"
            render={
              <Link
                href={`/workspaces/${workspaceId}/dashboards/${dashboardId}`}
              />
            }
          >
            {t("openPage")}
          </DropdownMenuItem>
          {storeUpdate ? <TemplateUpdateItem href={storeUpdate.href} /> : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Popover
        open={shortcuts}
        onOpenChange={(open) => {
          setShortcuts(open);
          if (!open) more.current?.focus();
        }}
      >
        <PopoverContent anchor={more} align="end" aria-label={t("shortcuts")}>
          <h2 className="m-0 text-sm font-semibold text-ink">
            {t("shortcuts")}
          </h2>
          <ShortcutList keys={keys} />
        </PopoverContent>
      </Popover>
      <IconButton
        variant="ghost"
        icon="panel-end"
        label={
          model.inspectorCollapsed ? t("showInspector") : t("hideInspector")
        }
        aria-pressed={!model.inspectorCollapsed}
        onClick={() => model.setInspectorCollapsed(!model.inspectorCollapsed)}
        className="max-narrow:hidden"
      />
    </div>
  );
}

/** "Review template update" in More, while one concerns the dashboard. */
function TemplateUpdateItem({ href }: { href: string }) {
  const t = useT("studio.bar");
  return (
    <DropdownMenuItem icon="template" render={<Link href={href} />}>
      {t("templateUpdate")}
    </DropdownMenuItem>
  );
}

/**
 * The layers the bar opens (spec "Layers"; web UI redesign, stage 5, Task
 * 19): Play, full screen, and "Show on screens", the Build area's flyout
 * with the Studio's dashboard (its saved name) and, while the draft is
 * unsaved, the line that screens show the saved version. A save there
 * reads the devices again, so the live indicator and the count follow.
 * Rendered beside the frame, not in the bar: both are portalled, and
 * events in them then bubble through no region's handlers.
 */
export function StudioLayers() {
  const t = useT("studio.showOnScreens");
  const {
    workspaceId,
    can,
    state,
    draft,
    slide,
    theme,
    env,
    primaryFormat,
    draftLayouts,
    playing,
    setPlaying,
    assigning,
    setAssigning,
    degradable,
    heading,
    dirty,
  } = useStudio();
  const stopPlaying = useCallback(() => setPlaying(false), [setPlaying]);
  // The Studio's devices list failed to load: opening Show on screens
  // (which reads its own) reads it again too, so the bar's count and live
  // chip come back with it.
  const devicesFailed = degradable.devices.loadError !== null;
  const retryDevices = degradable.devices.retry;
  useEffect(() => {
    if (assigning && devicesFailed) retryDevices();
  }, [assigning, devicesFailed, retryDevices]);
  return (
    <>
      {playing && slide ? (
        <PlayMode
          document={draft}
          tokens={theme.tokens}
          env={env}
          primaryFormat={primaryFormat}
          layouts={draftLayouts}
          startSlideId={slide.id}
          onClose={stopPlaying}
          returnFocusTo={heading}
        />
      ) : null}
      {can.manageDevices ? (
        <ShowOnScreensFlyout
          workspaceId={workspaceId}
          dashboard={
            assigning ? { id: state.dashboardId, name: state.saved.name } : null
          }
          {...(dirty ? { notice: t("unsaved") } : {})}
          onOpenChange={(open) => setAssigning(open)}
          onSaved={degradable.reloadDevices}
        />
      ) : null}
    </>
  );
}
