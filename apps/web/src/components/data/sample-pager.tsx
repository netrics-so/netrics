"use client";
import type { DataPreview } from "@/lib/data-api";
import { useT } from "@/lib/i18n/client";

/**
 * One page of a preparation step's sample (#950): its rows, where they
 * start, and how many rows the step's full result has (null while a source
 * waits for its first report; missing from an older server).
 */
export type SamplePage = DataPreview & {
  rowCount?: number | null;
  offset?: number;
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
    <div className="data-sample-pager">
      <p className="page-meta" role="status">
        {summary}
      </p>
      {paged ? (
        <div className="data-form-actions">
          <button
            type="button"
            disabled={disabled || offset === 0}
            onClick={() => onPage(Math.max(0, offset - SAMPLE_PAGE_ROWS))}
          >
            {t("previous")}
          </button>
          <button
            type="button"
            disabled={disabled || !sample.truncated}
            onClick={() => onPage(offset + SAMPLE_PAGE_ROWS)}
          >
            {t("next")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
