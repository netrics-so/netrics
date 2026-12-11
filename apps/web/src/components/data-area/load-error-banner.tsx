"use client";

import type { ReactNode } from "react";

import type { Locale } from "@netrics/domain";
import { Banner } from "@netrics/ui/components/banner";

import { ApiError, apiErrorMessage, providerFailureMessage } from "@/lib/api";

/**
 * What the server said, for a failure's detail line: worded from the
 * catalog where the code is known, else the server's or the provider's
 * own (English) words, then marked so (`english`), as the runs tables
 * mark a provider's reason (sync-run-parts.tsx).
 */
export type ErrorDetail = { text: string; english: boolean };

/** The detail of a request that failed (thrown). */
export function errorDetail(cause: unknown, locale: Locale): ErrorDetail {
  const text = apiErrorMessage(cause, locale);
  const raw =
    cause instanceof ApiError
      ? cause.code
      : cause instanceof Error
        ? cause.message
        : null;
  return { text, english: locale !== "en" && raw !== null && text === raw };
}

/** The detail of a provider's refusal (a check that answered not ok). */
export function failureDetail(
  failure: { code?: string | null; message: string },
  locale: Locale,
): ErrorDetail {
  const text = providerFailureMessage(failure, locale);
  return {
    text,
    english: locale !== "en" && text === failure.message,
  };
}

/**
 * A panel's request that failed (plan Task 18): a title and what to do
 * about it in the viewer's language, then what the server said as a
 * quieter detail line, never the server's words alone ("malformed or
 * unsupported credential envelope" says nothing a member can act on).
 * `action` is the way out, usually "Try again".
 */
export function LoadErrorBanner({
  title,
  description,
  detail,
  action,
  alert = false,
}: {
  title: string;
  /** What to do: try again, reconnect, upload the key again. */
  description: string;
  detail: ErrorDetail | null;
  action?: ReactNode;
  /** Read out at once: the answer to something the user just did. */
  alert?: boolean;
}) {
  return (
    <Banner
      tone="error"
      title={title}
      {...(alert ? { role: "alert" } : {})}
      {...(action ? { action } : {})}
    >
      <p className="m-0">{description}</p>
      {detail ? (
        <p
          className="m-0 text-[13px] leading-5 break-words"
          {...(detail.english ? { lang: "en" } : {})}
        >
          {detail.text}
        </p>
      ) : null}
    </Banner>
  );
}
