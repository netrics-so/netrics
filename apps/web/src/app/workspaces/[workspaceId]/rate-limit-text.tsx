"use client";

import { useLocale } from "@/lib/i18n/client";
import { rateLimitLabel } from "@/lib/rate-limit";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

/**
 * "Vercel limit reached, continuing at 10:40" (#781), at the viewer's
 * clock (ADR 0025 §8); null when no limit holds.
 */
function useRateLimitLabel(
  rateLimitedUntil: string | null | undefined,
  connectorName: string,
): string | null {
  const locale = useLocale();
  const zone = useViewerTimeZone();
  return rateLimitLabel({ rateLimitedUntil }, connectorName, locale, zone);
}

/** The rate-limit text alone, for the connection's health card. */
export function RateLimitText({
  rateLimitedUntil,
  connectorName,
}: {
  rateLimitedUntil: string | null | undefined;
  connectorName: string;
}) {
  return useRateLimitLabel(rateLimitedUntil, connectorName);
}
