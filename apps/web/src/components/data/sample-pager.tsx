"use client";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import type { DataPreview } from "@/lib/data-api";
import { useT } from "@/lib/i18n/client";

/**
 * One page of a preparation step's sample (#950): its rows, where they
 * start, and how many rows the step's full result has (null while a source
 * waits for its first report; missing from an older server). A cast step's
 * sample also has the rows that step could not read, with up to 5 of the
 * texts (#1182; missing from an older server and for other steps).
 */
export type SamplePage = DataPreview & {
  rowCount?: number | null;
  offset?: number;
  rejectedRows?: number;
  rejectedExamples?: string[];
  /**
   * The step this sample is of, when the editor's selection can move on
   * before its sample arrives (the selected step's own sample).
   */
  step?: string;
};

/** Rows per sample page; the API's preview maximum. */
export const SAMPLE_PAGE_ROWS = 100;

/** The full result's row count and buttons to page through it. */
export function SamplePager({
  sample,
  disabled,
  onPage,
}: {
  sample: SamplePage;
  disabled: boolean;
  onPage: (offset: number) => void;
}) {
  const t = useT("data");
  const offset = sample.offset ?? 0,
    count = sample.rowCount;
  if (count === null) return null;
  const summary =
    count === undefined
      ? sample.truncated
        ? t("sampleRowsAtLeast", { count: sample.rows.length })
        : t("sampleRows", { count: sample.rows.length })
      : sample.rows.length && (offset > 0 || sample.truncated)
        ? t("rowRange", {
            from: offset + 1,
            to: offset + sample.rows.length,
            count,
          })
        : t("sampleRows", { count });
  const paged = count !== undefined && (offset > 0 || sample.truncated);
  return (
    <div
      data-slot="sample-pager"
      role="group"
      aria-label={t("samplePages")}
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2"
    >
      <p
        role="status"
        className="m-0 min-w-0 text-[13px] leading-5 text-ink-muted tabular-nums"
      >
        {summary}
      </p>
      {paged ? (
        <Actions>
          <Button
            variant="secondary"
            size="small"
            disabled={disabled || offset === 0}
            onClick={() => onPage(Math.max(0, offset - SAMPLE_PAGE_ROWS))}
          >
            {t("previous")}
          </Button>
          <Button
            variant="secondary"
            size="small"
            disabled={disabled || !sample.truncated}
            onClick={() => onPage(offset + SAMPLE_PAGE_ROWS)}
          >
            {t("next")}
          </Button>
        </Actions>
      ) : null}
    </div>
  );
}
