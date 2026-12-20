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
import { useRouter } from "next/navigation";
import { useMemo, useTransition, type ReactNode } from "react";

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
 * A row that needs the person (an update to review or to carry on, for a
 * role that may) also stands above the table as a warning Banner with
 * that action as a visible button: the package's DataTable keeps row
 * actions in the row menu only, which a pointer sees on hover.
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
  const locale = useLocale();
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const columns = useColumns();
  // The rows whose update the person can review or carry on.
  const attention = can.update
    ? rows.filter((row) => row.updateHref !== null)
    : [];
  const updateLabel = (row: InstallRow) =>
    row.status === "progress" ? t("menu.continue") : t("menu.review");

  function menuOf(row: InstallRow): ReactNode {
    const items: ReactNode[] = [];
    if (can.update && row.updateHref)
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
      {attention.map((row) => (
        <Banner
          key={row.requestId}
          tone="warning"
          title={t(
            row.status === "progress"
              ? "attention.progress"
              : "attention.update",
            { name: row.name },
          )}
          data-testid="install-attention"
          action={
            <Button variant="secondary" size="small" icon="refresh" asChild>
              <Link href={row.updateHref!}>{updateLabel(row)}</Link>
            </Button>
          }
        />
      ))}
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
              onClick={() => startRetry(() => router.refresh())}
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
