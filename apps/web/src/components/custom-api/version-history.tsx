"use client";

import { useMemo, useRef, useState } from "react";

import type {
  CustomApiDefinition,
  CustomApiVersionHistory,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { useConfirmation, type Question } from "@/components/confirm-dialog";
import {
  errorDetail,
  LoadErrorBanner,
  type ErrorDetail,
} from "@/components/page/load-error-banner";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { apiErrorMessage } from "@/lib/api";
import { getVersion, listVersions, restoreVersion } from "@/lib/custom-api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

import { CustomApiSummary } from "./summary";

export interface HistoryClient {
  listVersions: typeof listVersions;
  getVersion: typeof getVersion;
  restoreVersion: typeof restoreVersion;
}

const defaultHistoryClient: HistoryClient = {
  listVersions,
  getVersion,
  restoreVersion,
};

type Entry = CustomApiVersionHistory["versions"][number];

/**
 * Restoring a version (#808): asks first; a confirmed restore saves the
 * old document as a new version on top of `baseVersion` (the stale check).
 */
export async function restoreFlow(
  client: Pick<HistoryClient, "restoreVersion">,
  ask: (question: Question) => Promise<boolean>,
  input: {
    workspaceId: string;
    definitionId: string;
    version: number;
    baseVersion: number;
    question: Question;
  },
): Promise<{ restored: false } | { restored: true; currentVersion: number }> {
  if (!(await ask(input.question))) return { restored: false };
  const { definition } = await client.restoreVersion(
    input.workspaceId,
    input.definitionId,
    input.version,
    input.baseVersion,
  );
  return { restored: true, currentVersion: definition.currentVersion };
}

/**
 * A custom API's History tab (#808, plan Task 20): its versions newest
 * first, 20 a page, as a table: the version (the current one marked),
 * when it was saved and by whom, and what it holds (an earlier version
 * it equals, its data sets and fields). Each row's menu: View (the
 * version read only, in a flyout) and "Restore this version", which asks
 * in a dialog that names the version; the current version cannot be
 * restored onto itself, and a member who may not change the custom API
 * sees why (`restoreReason`). A restore is a new version: the page
 * reloads with it and tells the result.
 */
export function VersionHistory({
  workspaceId,
  definitionId,
  currentVersion,
  restoreReason,
  initial,
  client = defaultHistoryClient,
}: {
  workspaceId: string;
  definitionId: string;
  currentVersion: number;
  /** Why restoring is not possible (role, archived), or null. */
  restoreReason: string | null;
  /** The first page, rendered by the server. */
  initial: CustomApiVersionHistory;
  client?: HistoryClient;
}) {
  const t = useT("customApi.history");
  const common = useT("common");
  const locale = useLocale();
  const zone = useViewerTimeZone();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const { ask, dialog } = useConfirmation();
  const [page, setPage] = useState<CustomApiVersionHistory>(initial);
  // The `before` of each older page shown, so Newer can go back.
  const [before, setBefore] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{
    detail: ErrorDetail;
    retry: () => void;
  } | null>(null);
  const [viewing, setViewing] = useState<{
    entry: Entry;
    document: CustomApiDefinition;
  } | null>(null);
  const sequence = useRef(0);
  const restoring = useRef(false);

  const when = useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: zone,
    });
    return (entry: Entry) => format.format(Date.parse(entry.createdAt));
  }, [locale, zone]);

  async function load(older: number | undefined, stack: number[]) {
    const request = ++sequence.current;
    setLoading(true);
    setFailure(null);
    try {
      const next = await client.listVersions(workspaceId, definitionId, older);
      if (request !== sequence.current) return;
      setPage(next);
      setBefore(stack);
    } catch (cause) {
      if (request === sequence.current)
        setFailure({
          detail: errorDetail(cause, locale),
          retry: () => void load(older, stack),
        });
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }

  async function view(entry: Entry) {
    setFailure(null);
    try {
      const { document } = await client.getVersion(
        workspaceId,
        definitionId,
        entry.version,
      );
      setViewing({ entry, document });
    } catch (cause) {
      setFailure({
        detail: errorDetail(cause, locale),
        retry: () => void view(entry),
      });
    }
  }

  async function restore(version: number) {
    if (restoring.current) return;
    restoring.current = true;
    try {
      const result = await restoreFlow(client, ask, {
        workspaceId,
        definitionId,
        version,
        baseVersion: currentVersion,
        question: {
          title: t("restoreTitle", { version }),
          text: t("restoreConfirm", { version }),
          confirm: t("restoreAction", { version }),
          cancel: common("cancel"),
        },
      });
      if (!result.restored) return;
      notify({
        kind: "success",
        title: t("restored", { version, current: result.currentVersion }),
      });
      // The page reloads with the new version (its history starts over).
      refreshRoute();
    } catch (cause) {
      notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    } finally {
      restoring.current = false;
    }
  }

  const columns = useMemo<DataTableColumn<Entry>[]>(
    () => [
      {
        id: "version",
        label: t("columns.version"),
        role: "primary",
        priority: "always",
        cell: (entry) => (
          <DataTableName
            title={t("versionName", { version: entry.version })}
            {...(entry.sameAs !== null
              ? { description: t("sameAs", { version: entry.sameAs }) }
              : {})}
          />
        ),
      },
      {
        id: "status",
        label: t("columns.status"),
        role: "status",
        minWidth: chipLeastWidth([t("current")]),
        cell: (entry) =>
          entry.current ? (
            <StatusChip tone="ok">{t("current")}</StatusChip>
          ) : null,
      },
      {
        id: "when",
        label: t("columns.when"),
        // A <time> in a table never wraps (#1140): the column holds the
        // longest date and time whole. Over every day of a year, hour and
        // minute, in a cell's 14 px type: "May 26, 2026, 10:00 AM"
        // 150.9 px (German "06.06.2026, 06:00" 119.8 px), and the cell's
        // 2 rem of padding: 182.9 of 188 px. custom-api-journey checks
        // it (expectLongestTimesFit).
        minWidth: 11.75,
        cell: (entry) => <time dateTime={entry.createdAt}>{when(entry)}</time>,
      },
      {
        id: "author",
        label: t("columns.author"),
        priority: "low",
        width: "fill",
        minWidth: 8,
        cell: (entry) => entry.author?.name ?? t("unknownAuthor"),
        truncate: (entry) => entry.author?.name ?? t("unknownAuthor"),
      },
      {
        id: "changes",
        label: t("columns.changes"),
        priority: "low",
        cell: (entry) =>
          t("summary", {
            streams: entry.summary.streams,
            fields: entry.summary.fields,
          }),
      },
    ],
    [t, when],
  );

  const paged = before.length > 0 || page.nextBefore !== null;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {failure ? (
        <LoadErrorBanner
          title={t("loadFailed")}
          description={t("loadFailedDescription")}
          detail={failure.detail}
          alert
          action={
            <Button variant="secondary" size="small" onClick={failure.retry}>
              {t("retry")}
            </Button>
          }
        />
      ) : null}
      <DataTable<Entry>
        label={t("tableLabel")}
        columns={columns}
        rows={page.versions}
        rowKey={(entry) => entry.id}
        locale={locale}
        loading={loading}
        rowMenu={(entry) => (
          <>
            <DropdownMenuItem onClick={() => void view(entry)}>
              {t("view")}
            </DropdownMenuItem>
            <DropdownMenuItem
              icon="refresh"
              disabled={entry.current || restoreReason !== null}
              disabledReason={
                entry.current
                  ? t("currentReason")
                  : (restoreReason ?? undefined)
              }
              onClick={() => void restore(entry.version)}
            >
              {t("restore")}
            </DropdownMenuItem>
          </>
        )}
        rowMenuLabel={(entry) => t("menuLabel", { version: entry.version })}
        empty={<EmptyState icon="inbox" title={t("empty")} />}
        footer={
          paged ? (
            <nav aria-label={t("pagesLabel")}>
              <Actions align="end">
                <Button
                  variant="secondary"
                  icon="chevron-left"
                  disabled={loading || before.length === 0}
                  onClick={() => {
                    const stack = before.slice(0, -1);
                    void load(stack.at(-1), stack);
                  }}
                >
                  {t("newer")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={loading || page.nextBefore === null}
                  onClick={() => {
                    const next = page.nextBefore;
                    if (next !== null) void load(next, [...before, next]);
                  }}
                >
                  {t("older")}
                </Button>
              </Actions>
            </nav>
          ) : undefined
        }
      />
      <GuardedFlyout
        open={viewing !== null}
        onOpenChange={(open) => (open ? undefined : setViewing(null))}
        title={
          viewing
            ? t("viewTitle", { version: viewing.entry.version })
            : t("title")
        }
        {...(viewing
          ? { description: t("viewDescription", { time: when(viewing.entry) }) }
          : {})}
        closeLabel={common("close")}
        footer={
          <Button variant="secondary" onClick={() => setViewing(null)}>
            {common("close")}
          </Button>
        }
      >
        {viewing ? (
          <CustomApiSummary
            definition={{ document: viewing.document }}
            readOnlyNote={false}
            headingLevel={3}
          />
        ) : null}
      </GuardedFlyout>
      {dialog}
    </div>
  );
}
