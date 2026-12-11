"use client";

import type { ReactNode } from "react";

import type { Locale } from "@netrics/domain";
import { Banner } from "@netrics/ui/components/banner";

import { ZodError } from "zod";

import { ApiError, apiErrorMessage } from "@/lib/api";
import { providerText } from "@/lib/provider-text";

/**
 * What the server said, for a failure's detail line: worded from the
 * catalog where the code is known, else the server's or the provider's
 * own (English) words, then marked so (`english`), by the same rule as a
 * run's reason (lib/provider-text).
 */
export type ErrorDetail = { text: string; english: boolean };

/** The detail of a request that failed (thrown). */
export function errorDetail(cause: unknown, locale: Locale): ErrorDetail {
  if (cause instanceof ApiError && !/^[a-z_]+$/.test(cause.code))
    // A provider's refusal in its own words (apiErrorMessage words it so).
    return providerText(
      { code: cause.details.errorCode ?? null, message: cause.code },
      locale,
    );
  const text = apiErrorMessage(cause, locale);
  // A code, invalid input and anything that is not an Error are worded
  // from the catalog; only an Error's own message (a network error) is
  // the browser's English.
  const own =
    cause instanceof Error &&
    !(cause instanceof ApiError) &&
    !(cause instanceof ZodError);
  return { text, english: own && locale !== "en" };
}

/** The detail of a provider's refusal (a check that answered not ok). */
export function failureDetail(
  failure: { code?: string | null | undefined; message: string },
  locale: Locale,
): ErrorDetail {
  return providerText(failure, locale);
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
