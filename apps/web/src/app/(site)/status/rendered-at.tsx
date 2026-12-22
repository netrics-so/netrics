"use client";

import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

/**
 * "Checked at …": when the server checked, in the viewer's zone (#749),
 * not the server's. The server page passes the instant; the status
 * page's header shows it as its description.
 */
export function RenderedAt({ at }: { at: string }) {
  const t = useT("shell.status");
  const locale = useLocale();
  const timeZone = useViewerTimeZone();
  return (
    <span data-testid="status-checked-at">
      {t("checkedAt", {
        time: new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeStyle: "medium",
          timeZone,
        }).format(new Date(at)),
      })}
    </span>
  );
}
