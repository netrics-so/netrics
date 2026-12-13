"use client";

import { useMemo } from "react";

import type { CustomApiRequestLogEntry } from "@netrics/contracts";
import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { useLocale, useT } from "@/lib/i18n/client";

/**
 * The pages a test request read: page, method, status, time, size and the
 * URL as the server redacted it. A table of its own width that scrolls
 * sideways inside itself (`overflow="scroll"`): the URL is long data, cut
 * with its whole text as title. A status of 400 and up, or none, is a
 * failure, said in words as well as in colour.
 */
export function RequestLog({
  log,
  titled = true,
}: {
  log: readonly CustomApiRequestLogEntry[];
  /** Shows its own "Requests" title; off where a part's title names it. */
  titled?: boolean;
}) {
  const t = useT("customApi.log");
  const locale = useLocale();
  const columns = useMemo((): DataTableColumn<CustomApiRequestLogEntry>[] => {
    const kb = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    return [
      {
        id: "page",
        header: t("columns.page"),
        role: "primary",
        align: "end",
        cell: (entry) => entry.page,
      },
      { id: "method", header: t("columns.method"), cell: (e) => e.method },
      {
        id: "status",
        header: t("columns.status"),
        role: "status",
        cell: (entry) =>
          entry.status !== null && entry.status < 400 ? (
            <StatusChip tone="ok">{String(entry.status)}</StatusChip>
          ) : (
            <StatusChip tone="error">
              {entry.status === null
                ? t("noStatus")
                : `${entry.status} · ${t("failed")}`}
            </StatusChip>
          ),
      },
      {
        id: "time",
        header: t("columns.time"),
        align: "end",
        cell: (entry) => t("ms", { ms: entry.durationMs }),
      },
      {
        id: "size",
        header: t("columns.size"),
        align: "end",
        cell: (entry) => t("kb", { kb: kb.format(entry.bytes / 1024) }),
      },
      {
        id: "url",
        header: t("columns.url"),
        truncate: (entry) => entry.url,
        cell: (entry) => entry.url,
      },
    ];
  }, [t, locale]);
  if (log.length === 0) return null;
  return (
    <section className="flex min-w-0 flex-col gap-2" aria-label={t("title")}>
      {titled ? (
        <h3 className="m-0 text-sm leading-5 font-semibold text-ink">
          {t("title")}
        </h3>
      ) : null}
      <DataTable<CustomApiRequestLogEntry>
        label={t("tableLabel")}
        columns={columns}
        rows={[...log]}
        rowKey={(entry) => String(entry.page)}
        locale={locale}
        overflow="scroll"
        empty={null}
      />
    </section>
  );
}
