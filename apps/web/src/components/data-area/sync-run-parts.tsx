"use client";

import type { SyncRun } from "@netrics/contracts";
import { localizedProviderFailure } from "@netrics/domain";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";
import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useLocale, useT } from "@/lib/i18n/client";

import { RelativeTime } from "./relative-time";

/*
 * A sync run as every runs table of the Data area shows it (Sync health,
 * a source's Overview and its Sync tab): the result a member sees, how
 * long it took, and its error in the viewer's language with the
 * provider's own words. One module, so the three tables never drift.
 */

/** What a member sees of a run: a "continued" run succeeded. */
export type SyncRunResult = "succeeded" | "failed" | "running";

export function resultOf(run: Pick<SyncRun, "status">): SyncRunResult {
  return run.status === "continued" ? "succeeded" : run.status;
}

export const RESULT_TONES: Record<SyncRunResult, StatusTone> = {
  succeeded: "ok",
  failed: "error",
  running: "neutral",
};

/** The run's result as a chip (Succeeded, Failed, Running). */
export function SyncRunResultChip({ run }: { run: Pick<SyncRun, "status"> }) {
  const t = useT("sources.syncHealth");
  const result = resultOf(run);
  return (
    <StatusChip tone={RESULT_TONES[result]}>
      {t(`results.${result}`)}
    </StatusChip>
  );
}

/** "12 s", "4 min 5 s", "1 h 20 min"; null while running. */
export function useDuration() {
  const t = useT("sources.syncHealth");
  return useCallback(
    (run: Pick<SyncRun, "startedAt" | "finishedAt">): string | null => {
      if (!run.finishedAt) return null;
      const total = Math.max(
        0,
        Math.round(
          (Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000,
        ),
      );
      if (total < 60) return t("duration.seconds", { s: total });
      if (total < 3600)
        return t("duration.minutes", {
          m: Math.floor(total / 60),
          s: total % 60,
        });
      return t("duration.hours", {
        h: Math.floor(total / 3600),
        m: Math.floor((total % 3600) / 60),
      });
    },
    [t],
  );
}

export type ErrorParts = {
  /** The error class in the viewer's language. */
  label: string;
  /** The reason: translated, or the provider's own (English) words. */
  reason: string | null;
  /** The reason is the provider's English text, not a translation. */
  english: boolean;
};

type RunError = Pick<SyncRun, "errorClass" | "errorMessage"> &
  Partial<Pick<SyncRun, "errorCode">>;

/**
 * A failed run's error (#781): the class in the viewer's language, then
 * the reason the catalog knows (a refused key, #795; runs recorded before
 * codes are found by their exact text, #378) or the provider's own words.
 * A rate limit says all there is in its class: when syncing continues is
 * on the connection.
 */
export function useErrorParts() {
  const t = useT("connections.detail.errorClass");
  const locale = useLocale();
  return useCallback(
    (run: RunError): ErrorParts | null => {
      if (!run.errorClass) return null;
      const detail =
        run.errorClass !== "rate_limited" && run.errorMessage
          ? run.errorMessage
          : null;
      const translated = detail
        ? localizedProviderFailure(
            { code: run.errorCode ?? null, message: detail },
            locale,
          )
        : null;
      return {
        label: t(run.errorClass),
        reason: translated ?? detail,
        english: translated === null && detail !== null && locale !== "en",
      };
    },
    [t, locale],
  );
}

/** The error as one line of text (a cut cell's title, a phone line). */
export const errorText = (parts: ErrorParts | null) =>
  parts === null
    ? ""
    : parts.reason
      ? `${parts.label}: ${parts.reason}`
      : parts.label;

/**
 * The error as it is read: the provider's English words in a German UI
 * are marked `lang="en"`, so a screen reader reads them in English.
 */
export function errorContent(parts: ErrorParts | null): ReactNode {
  if (parts === null) return "—";
  if (!parts.reason) return parts.label;
  return parts.english ? (
    <>
      {parts.label}: <span lang="en">{parts.reason}</span>
    </>
  ) : (
    errorText(parts)
  );
}

/** How much wider a line must get before a "Show the whole error" goes. */
const SETTLE_PX = 24;

/**
 * A run's first cell in a source's runs tables (Overview, Sync tab):
 * when it started, and for a failed run its whole error on a line under
 * it, wrapping at any width (the provider's English marked `lang="en"`):
 * the error is never cut to a tooltip. An error taller than four lines
 * at the current width starts at four, with "Show the whole error"
 * (measured in the browser, again when the width changes; the server and
 * the first render show four lines, without the button).
 */
export function RunStartedCell({
  run,
}: {
  run: Pick<SyncRun, "startedAt" | "errorClass" | "errorMessage" | "errorCode">;
}) {
  const t = useT("sources.connectionPage.runs");
  const locale = useLocale();
  const parts = useErrorParts()(run);
  const [open, setOpen] = useState(false);
  const [taller, setTaller] = useState(false);
  const line = useRef<HTMLSpanElement>(null);
  const id = useId();
  // The width at which the line was last found taller: the button can
  // move the page's scrollbar, and with it the width by a few pixels, so
  // it goes again only once the line is clearly wider (no flicker).
  const tallerAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    const element = line.current;
    if (!element || open) return;
    const measure = () => {
      const width = element.clientWidth;
      if (element.scrollHeight > element.clientHeight + 1) {
        tallerAt.current = width;
        setTaller(true);
      } else if (
        tallerAt.current === null ||
        width > tallerAt.current + SETTLE_PX
      ) {
        tallerAt.current = null;
        setTaller(false);
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open, parts?.label, parts?.reason]);
  return (
    <span className="flex min-w-0 flex-col gap-0.5 py-1">
      <span className="text-ink">
        <RelativeTime value={run.startedAt} locale={locale} />
      </span>
      {parts ? (
        <>
          <span
            ref={line}
            id={id}
            className={
              open
                ? "text-[13px] leading-5 [overflow-wrap:anywhere] whitespace-normal text-ink-muted"
                : "line-clamp-4 text-[13px] leading-5 [overflow-wrap:anywhere] whitespace-normal text-ink-muted"
            }
          >
            {errorContent(parts)}
          </span>
          {taller || open ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={id}
              onClick={() => setOpen(!open)}
              className="relative z-10 self-start rounded-small text-[13px] leading-5 font-medium text-ink underline underline-offset-2 outline-none focus-visible:focus-ring"
            >
              {open ? t("showLess") : t("showMore")}
            </button>
          ) : null}
        </>
      ) : null}
    </span>
  );
}
