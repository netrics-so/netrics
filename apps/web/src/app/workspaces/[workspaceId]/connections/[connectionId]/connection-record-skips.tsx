"use client";

import type { ConnectionRecordSkips as StreamRecordSkips } from "@netrics/contracts";
import { Card } from "@netrics/ui/components/card";
import { cn } from "@netrics/ui/lib/cn";

import { TextWithTime } from "@/components/data-area/text-with-time";
import { useLocale, useT } from "@/lib/i18n/client";

/**
 * A custom API connection's skipped records (#834 review) on the Sync tab:
 * per stream, how many records the last sync skipped (a failed one too,
 * as far as it committed pages) and which field that may not be empty
 * was empty or unreadable in them (paths only, never values). A stream
 * that skipped records is in the warning ink, with words, not colour
 * alone. Nothing before the first sync.
 */
export function ConnectionRecordSkips({
  streams,
}: {
  streams: readonly StreamRecordSkips[];
}) {
  const locale = useLocale();
  const t = useT("sources.recordSkips");
  if (streams.length === 0) return null;
  const skipping = streams.some((stream) => stream.skipped > 0);
  return (
    <Card
      id="record-skips"
      title={t("title")}
      headingLevel={2}
      {...(skipping ? { description: t("help") } : {})}
    >
      <ul className="m-0 flex min-w-0 list-none flex-col gap-3 p-0 text-sm leading-5 break-words">
        {streams.map((stream) => (
          <li key={stream.streamKey} className="flex min-w-0 flex-col gap-1">
            <span
              className={cn(stream.skipped > 0 ? "text-warn-ink" : "text-ink")}
            >
              <TextWithTime
                format={(time) =>
                  t(stream.skipped > 0 ? "summary" : "none", {
                    count: stream.skipped,
                    stream: stream.streamName,
                    time,
                  })
                }
                value={stream.checkedAt}
                locale={locale}
              />
            </span>
            {stream.skippedFields.length ? (
              <ul className="m-0 flex list-disc flex-col gap-1 ps-5 text-[13px] text-ink-muted">
                {stream.skippedFields.map((field) => (
                  <li key={field.path}>
                    {t("field", { path: field.path, count: field.count })}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
