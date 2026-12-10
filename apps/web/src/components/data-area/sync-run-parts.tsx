"use client";

import type { SyncRun } from "@netrics/contracts";
import { localizedProviderFailure } from "@netrics/domain";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";
import { useCallback, type ReactNode } from "react";

import { useLocale, useT } from "@/lib/i18n/client";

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
