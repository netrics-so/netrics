"use client";

import {
  CUSTOM_API_IMAGE_SKIP_REASONS,
  type ConnectionItemImages as StreamItemImages,
} from "@netrics/contracts";
import { Card } from "@netrics/ui/components/card";

import { TextWithTime } from "@/components/data-area/text-with-time";
import { useLocale, useT } from "@/lib/i18n/client";

/**
 * A custom API connection's item images (#809) on the Sync tab: per image
 * stream, how many of its newest items' images are stored, when they were
 * last checked, and how many were skipped, by reason (in the warning ink,
 * with words). Nothing for a connection without image streams, or before
 * their first check.
 */
export function ConnectionItemImages({
  streams,
}: {
  streams: readonly StreamItemImages[];
}) {
  const locale = useLocale();
  const t = useT("sources.itemImages");
  if (streams.length === 0) return null;
  return (
    <Card id="item-images" title={t("title")} headingLevel={2}>
      <ul className="m-0 flex min-w-0 list-none flex-col gap-3 p-0 text-sm leading-5 break-words">
        {streams.map((stream) => (
          <li key={stream.streamKey} className="flex min-w-0 flex-col gap-1">
            <span className="text-ink">
              <TextWithTime
                format={(time) =>
                  t("summary", {
                    stored: stream.stored + stream.unchanged,
                    stream: stream.streamName,
                    time,
                  })
                }
                value={stream.checkedAt}
                locale={locale}
              />
              {stream.skipped > 0 ? (
                <>
                  {" · "}
                  <span className="text-warn-ink">
                    {t("skipped", { skipped: stream.skipped })}
                  </span>
                </>
              ) : null}
            </span>
            {stream.skipped > 0 ? (
              <ul className="m-0 flex list-disc flex-col gap-1 ps-5 text-[13px] text-ink-muted">
                {CUSTOM_API_IMAGE_SKIP_REASONS.flatMap((reason) => {
                  const count = stream.skippedReasons[reason];
                  return count
                    ? [
                        <li key={reason}>
                          {count} × {t(`reasons.${reason}`)}
                        </li>,
                      ]
                    : [];
                })}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
