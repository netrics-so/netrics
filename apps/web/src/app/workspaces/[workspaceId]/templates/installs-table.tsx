"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { Section } from "@netrics/ui/components/section";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";
import Link from "next/link";
import { useMemo, useTransition, type ReactNode } from "react";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { useLocale, useT } from "@/lib/i18n/client";

import type { InstallRow, InstallStatus } from "./install-rows";

/*
 * "Installed" on the Templates index (spec "Templates"): the installs of
 * both templates in a DataTable. Name is the row's link (an App
 * Portfolio's installed page, a Developer Portfolio's products), then the
 * template, its dashboards and where it stands; the row's menu holds what
 * that state calls for (Review update or Continue update), Change apps or
 * Products, and Open dashboard, each only for a role that may use it.
 * Change apps follows the update page: not while an update is under way
 * (the scope page says the update comes first), not for a problem.
 *
 * The rows that need the person (an update to review or to carry on,
 * updateAction, for a role that may) also stand above the table in ONE
 * warning Banner: one install is named with its action as a button
 * ("Review update", named with the install); several are counted, each
 * a link of its own to its update, so no install is favoured over the
 * others and the page shows one notice, not a stack. Interim: the
 * package's DataTable keeps row actions in the row menu only (#1307).
 * The section's line counts them ("4 installed · 1 needs you"); while a
 * list is unread it is left out, since any count would be partial.
 *
 * The rows keep the API's order (oldest install first); a short list
 * needs no sorting, so the keyboard goes from the cards to the rows.
 *
 * Nothing installed is one line, no frame. A list that could not be read
 * (`unread`) is named by an info Banner with Try again, and then the line
 * is not shown: "nothing installed" would not be true.
 */

/** A status's chip tone (Task 24's installed page uses the same). */
export const TONES: Record<InstallStatus, StatusTone> = {
  upToDate: "ok",
  update: "warning",
  progress: "warning",
  problem: "error",
};

export type InstallsTableProps = {
  rows: InstallRow[];
  /** The install lists that could not be read. */
  unread: readonly ("stores" | "developer")[];
  /** What the role may do from a row's menu. */
  can: {
    /** Review or carry on an update (data:edit and dashboards:create). */
    update: boolean;
    /** Change an App Portfolio's apps (data:edit and dashboards:create). */
    changeApps: boolean;
    /** A Developer Portfolio's products (data:edit, data:publish, dashboards:create). */
    products: boolean;
  };
};

/** The columns; the same for the table and its skeleton. */
function useColumns(): DataTableColumn<InstallRow>[] {
  const t = useT("templatesPage");
  const storesT = useT("storeTemplate");
  const developerT = useT("developerTemplate");
  const locale = useLocale();
  return useMemo(() => {
    const number = new Intl.NumberFormat(locale);
    const templateName = (row: InstallRow) =>
      row.template === "developer" ? developerT("title") : storesT("title");
    return [
      {
        id: "name",
        label: t("table.name"),
        role: "primary",
        priority: "always",
        cell: (row) => <DataTableName title={row.name} />,
      },
      {
        id: "template",
        label: t("table.template"),
        // On a phone's row line too: which template a row is.
        cell: templateName,
      },
      {
        id: "dashboards",
        label: t("table.dashboards"),
        align: "end",
        priority: "low",
        cell: (row) => number.format(row.dashboards),
      },
      {
        id: "status",
        label: t("table.status"),
        role: "status",
        minWidth: chipLeastWidth(
          (Object.keys(TONES) as InstallStatus[]).map((status) =>
            t(`status.${status}`),
          ),
        ),
        cell: (row) => (
          <StatusChip tone={TONES[row.status]}>
            {t(`status.${row.status}`)}
          </StatusChip>
        ),
      },
    ];
  }, [t, storesT, developerT, locale]);
}

export function InstallsTable({ rows, unread, can }: InstallsTableProps) {
  const t = useT("templatesPage");
  const updatesT = useT("storeUpdate");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const [retrying, startRetry] = useTransition();
  const columns = useColumns();
  // The rows whose update the person can review or carry on.
  const attention = can.update
    ? rows.filter((row) => row.updateAction !== null && row.updateHref)
    : [];
  const updateLabel = (row: InstallRow) =>
    updatesT(`actions.${row.updateAction ?? "review"}`);
  const namedLabel = (row: InstallRow) =>
    t("attention.actionLabel", { action: updateLabel(row), name: row.name });

  function menuOf(row: InstallRow): ReactNode {
    const items: ReactNode[] = [];
    if (can.update && row.updateAction && row.updateHref)
      items.push(
        <DropdownMenuItem
          key="update"
          icon="refresh"
          render={<Link href={row.updateHref} />}
        >
          {updateLabel(row)}
        </DropdownMenuItem>,
      );
    if (
      row.template === "stores" &&
      can.changeApps &&
      row.status !== "progress" &&
      row.status !== "problem"
    )
      items.push(
        <DropdownMenuItem
          key="apps"
          icon="pencil"
          render={<Link href={row.href} />}
        >
          {t("menu.changeApps")}
        </DropdownMenuItem>,
      );
    if (row.template === "developer" && can.products)
      items.push(
        <DropdownMenuItem
          key="products"
          icon="table"
          render={<Link href={row.href} />}
        >
          {t("menu.products")}
        </DropdownMenuItem>,
      );
    if (row.dashboardHref)
      items.push(
        <DropdownMenuItem
          key="dashboard"
          icon="dashboard"
          render={<Link href={row.dashboardHref} />}
        >
          {t("menu.openDashboard")}
        </DropdownMenuItem>,
      );
    return items.length ? items : null;
  }

  return (
    <Section
      title={t("installed.title")}
      {...(rows.length && unread.length === 0
        ? {
            description: t("installed.summary", {
              count: rows.length,
              updates: attention.length,
            }),
          }
        : {})}
    >
      {/* Interim until the DataTable has a visible row action (#1307). */}
      {attention.length === 1 ? (
        <Banner
          tone="warning"
          title={t(
            attention[0]!.updateAction === "continue"
              ? "attention.progress"
              : "attention.update",
            { name: attention[0]!.name },
          )}
          data-testid="install-attention"
          action={
            <Button variant="secondary" size="small" icon="refresh" asChild>
              <Link
                href={attention[0]!.updateHref!}
                aria-label={namedLabel(attention[0]!)}
              >
                {updateLabel(attention[0]!)}
              </Link>
            </Button>
          }
        />
      ) : attention.length > 1 ? (
        <Banner
          tone="warning"
          title={t("attention.several", { count: attention.length })}
          data-testid="install-attention"
        >
          <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
            {attention.map((row) => (
              <li key={row.requestId}>
                <Link
                  href={row.updateHref!}
                  className="rounded-small font-medium underline underline-offset-2 outline-none focus-visible:focus-ring"
                >
                  {namedLabel(row)}
                </Link>
              </li>
            ))}
          </ul>
        </Banner>
      ) : null}
      {unread.map((template) => (
        <Banner
          key={template}
          tone="info"
          title={t(`unread.${template}`)}
          data-testid={`installs-unread-${template}`}
          action={
            <Button
              variant="secondary"
              size="small"
              icon="refresh"
              loading={retrying}
              onClick={() => startRetry(() => refreshRoute())}
            >
              {t("retry")}
            </Button>
          }
        >
          {t("unread.text")}
        </Banner>
      ))}
      {rows.length ? (
        <DataTable
          label={t("table.label")}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.requestId}
          rowLink={(row, content) => <Link href={row.href}>{content}</Link>}
          rowMenu={menuOf}
          rowMenuLabel={(row) => t("menuLabel", { name: row.name })}
          locale={locale}
          empty={null}
        />
      ) : unread.length === 0 ? (
        <p className="m-0 text-sm text-ink-muted">{t("empty")}</p>
      ) : null}
    </Section>
  );
}

/** "Installed" while the page loads: the table's skeleton rows. */
export function InstallsTableSkeleton() {
  const t = useT("templatesPage");
  const columns = useColumns();
  return (
    <Section title={t("installed.title")}>
      <DataTable
        label={t("table.label")}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.requestId}
        loading
        loadingRows={2}
        empty={null}
      />
    </Section>
  );
}
