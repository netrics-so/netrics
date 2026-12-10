"use client";
import { useEffect, useRef } from "react";
import type { DataField } from "@netrics/domain";
import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { cn } from "@netrics/ui/lib/cn";
import { useLocale, useT } from "@/lib/i18n/client";

type Row = Record<string, unknown>;
type Indexed = { index: number; row: Row };

const NUMERIC = new Set(["decimal", "integer", "number"]);

/**
 * The rows of a preview or a sample, a column per field (the preview grid
 * of the Data editors): a DataTable that keeps every column at its least
 * width, so it scrolls sideways (in its pane, `inPane`, or in a region of
 * its own) and the page never does; in a pane its header stays at the top. Each value is cut to its column
 * with the whole text as its title.
 */
export function PreviewTable({
  fields,
  rows,
  loading = false,
  refreshing = false,
  focusColumn,
  focusRequest = 0,
  label,
  inPane = false,
}: {
  fields: DataField[];
  rows: Array<Record<string, unknown>>;
  loading?: boolean;
  /**
   * A newer sample is on its way (#950): the rows stay, dimmed, instead of
   * a loading line that would move them.
   */
  refreshing?: boolean;
  /** The column the table scrolls to when `focusRequest` changes. */
  focusColumn?: string;
  /**
   * Changes when the table should scroll to `focusColumn`: an explicit
   * choice, never a background refresh of the rows (#950).
   */
  focusRequest?: number;
  /** The table's name; "Preview rows" by default. */
  label?: string;
  /**
   * In a box with a height (an EditorFrame pane): the table's region
   * takes that height and scrolls both ways, its header held at the top.
   * Otherwise (a page section) it is as tall as its rows and scrolls
   * sideways. Either way a tab stop only while something overflows.
   */
  inPane?: boolean;
}) {
  const t = useT("data"),
    locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const focusIndex = fields.findIndex((field) => field.id === focusColumn);
  // Only an explicit request scrolls, never new rows: the index is read
  // through a ref, so the effect follows focusRequest alone.
  const focusAt = useRef(focusIndex);
  focusAt.current = focusIndex;
  useEffect(() => {
    if (!focusRequest || focusAt.current < 0) return;
    const headers = box.current?.querySelectorAll('[role="columnheader"]');
    headers?.[focusAt.current]?.scrollIntoView({
      block: "nearest",
      inline: "end",
    });
  }, [focusRequest]);

  const text = (value: unknown): string =>
    value === null || value === undefined
      ? t("nullValue")
      : typeof value === "boolean"
        ? t(value ? "true" : "false")
        : typeof value === "number"
          ? new Intl.NumberFormat(locale, {
              maximumFractionDigits: 12,
            }).format(value)
          : typeof value === "object"
            ? JSON.stringify(value)
            : String(value);

  const columns: DataTableColumn<Indexed>[] = fields.map((field, index) => {
    const value = ({ row }: Indexed) => row[field.id];
    return {
      id: field.id,
      header: field.name,
      description:
        t(`types.${field.type}`) + (field.unit ? " · " + field.unit : ""),
      priority: "always",
      ...(index === 0 ? { role: "primary" as const } : {}),
      ...(NUMERIC.has(field.type) ? { align: "end" as const } : {}),
      truncate: (row) => text(value(row)),
      cell: (row) => {
        const shown = value(row);
        // Not by colour alone: the words, muted and in italics.
        return shown === null || shown === undefined ? (
          <span data-null="" className="text-ink-muted italic">
            {text(shown)}
          </span>
        ) : (
          text(shown)
        );
      },
    };
  });

  const empty = <EmptyState icon="table" title={t("noRows")} />;

  const name = label ?? t("previewRows");
  const table = (
    <DataTable<Indexed>
      label={name}
      overflow="scroll"
      columns={columns}
      rows={rows.map((row, index) => ({ index, row }))}
      rowKey={({ index }) => String(index)}
      loading={loading && !rows.length}
      loadingRows={3}
      empty={empty}
    />
  );

  return (
    <div
      ref={box}
      data-slot="preview-table"
      aria-busy={loading || refreshing}
      className={cn(
        "flex min-w-0 flex-col gap-3",
        // In a pane: its height, so the table's region scrolls in it with
        // the header held.
        inPane && "h-full min-h-0",
        "transition-opacity duration-base ease-standard",
        refreshing && "opacity-60",
      )}
    >
      {loading ? (
        <p role="status" className="m-0 text-sm text-ink-muted">
          {t("loading")}
        </p>
      ) : null}
      {fields.length ? table : loading ? null : empty}
    </div>
  );
}
