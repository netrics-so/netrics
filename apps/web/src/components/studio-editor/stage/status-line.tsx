"use client";

import type { ReactNode } from "react";

import type { DashboardWidget } from "@netrics/contracts";
import { IconButton } from "@netrics/ui/components/icon-button";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { useLocale, useT } from "@/lib/i18n/client";
import { widgetName } from "@/lib/studio-document";

import { useKeys } from "../shared/shortcut-list";

/*
 * The quiet lines around the canvas box (web UI redesign, stage 5, Task
 * 11; spec "The picture" and "Status line"): above it what the canvas
 * shows and what needs a look, below it the dashboard's look and the
 * widget clipboard.
 */

/**
 * The line above the canvas: "Slide 3 · Sales", and as chips "Check"
 * when a placement has a problem and "2 cut off" when labels or texts do
 * not fit at a distance. Nothing more when all is well.
 */
export function CanvasLine({
  number,
  name,
  hasProblems,
  cutOff,
}: {
  number: number;
  /** The slide's own name, or null ("Slide 2" says it all). */
  name: string | null;
  hasProblems: boolean;
  /** Labels and texts cut off on this slide. */
  cutOff: number;
}) {
  const t = useT("studio.stage");
  return (
    <div className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
      <span className="min-w-0 truncate">
        {name ? t("slideNamed", { number, name }) : t("slide", { number })}
      </span>
      {hasProblems ? (
        <StatusChip tone="warning">{t("check")}</StatusChip>
      ) : null}
      {cutOff > 0 ? (
        <StatusChip tone="warning">{t("cutOff", { count: cutOff })}</StatusChip>
      ) : null}
    </div>
  );
}

/**
 * The widget clipboard: copy, paste and duplicate as icon buttons with
 * their shortcut in the tooltip, each disabled with its reason (nothing
 * selected, nothing copied, a format other than the primary). The keys
 * themselves are the Studio's shortcuts.
 */
export function ClipboardGroup({
  selected,
  clipboard,
  primary,
  onCopy,
  onPaste,
  onDuplicate,
}: {
  selected: DashboardWidget | null;
  clipboard: DashboardWidget | null;
  /** The primary format is edited: the only one widgets are added in. */
  primary: boolean;
  onCopy: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
}) {
  const t = useT("studio.stage");
  const locale = useLocale();
  const keys = useKeys();
  const needsSelection = !primary
    ? t("primaryOnly")
    : selected
      ? undefined
      : t("selectFirst");
  const needsCopy = !primary
    ? t("primaryOnly")
    : clipboard
      ? undefined
      : t("nothingCopied");
  return (
    <div
      role="group"
      aria-label={t("clipboard")}
      className="flex items-center gap-1"
    >
      <IconButton
        icon="copy"
        variant="ghost"
        label={t("copy")}
        shortcut={keys?.copy}
        aria-keyshortcuts="Control+C Meta+C"
        disabled={needsSelection !== undefined}
        disabledReason={needsSelection}
        onClick={onCopy}
      />
      <IconButton
        icon="paste"
        variant="ghost"
        label={
          clipboard && primary
            ? t("pasteNamed", { name: widgetName(clipboard, locale) })
            : t("paste")
        }
        shortcut={keys?.paste}
        aria-keyshortcuts="Control+V Meta+V"
        disabled={needsCopy !== undefined}
        disabledReason={needsCopy}
        onClick={onPaste}
      />
      <IconButton
        icon="duplicate"
        variant="ghost"
        label={t("duplicate")}
        shortcut={keys?.duplicate}
        aria-keyshortcuts="Control+D Meta+D"
        disabled={needsSelection !== undefined}
        disabledReason={needsSelection}
        onClick={onDuplicate}
      />
    </div>
  );
}

/**
 * The line below the canvas: the theme's name with its accent ("Midnight
 * · accent #3b82f6"), whether the header shows, and at the end the
 * clipboard group (`children`).
 */
export function StatusLine({
  themeName,
  accent,
  showHeader,
  children,
}: {
  themeName: string;
  accent: string;
  showHeader: boolean;
  children?: ReactNode;
}) {
  const t = useT("studio.stage");
  return (
    // One row at every width, so its height is known (the canvas fits
    // above it): the theme's name gives way first, then the accent's
    // words (the swatch stays), never the clipboard group.
    <div className="@container/status-line flex min-w-0 items-center gap-x-3 text-sm whitespace-nowrap text-ink-muted">
      <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
        <span className="min-w-0 truncate font-medium text-ink">
          {themeName}
        </span>
        <span aria-hidden="true">·</span>
        <span
          data-slot="accent-swatch"
          className="size-3 shrink-0 rounded-full ring-1 ring-line ring-inset"
          style={{ background: accent }}
          aria-hidden="true"
        />
        <span className="@max-[26rem]/status-line:sr-only">
          {t("accent", { color: accent })}
        </span>
      </span>
      <span className="shrink-0">
        {showHeader ? t("headerOn") : t("headerOff")}
      </span>
      {children ? <div className="shrink-0">{children}</div> : null}
    </div>
  );
}
