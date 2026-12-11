"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";

import { Checkbox } from "@netrics/ui/components/checkbox";
import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Toolbar } from "@netrics/ui/components/toolbar";

import type { AppleAdsAccount } from "@/lib/apple-ads";
import { useLocale, useT } from "@/lib/i18n/client";

/** Beyond this many ad accounts the table gets a search field. */
export const SEARCH_FROM = 10;
/** At most this many rows at once; search for the rest. */
export const SHOWN_AT_MOST = 50;

/**
 * The ad accounts an Apple Ads key reads, to tick the ones to connect
 * (the setup, #375, and "Add another ad account" on a connection, #395;
 * plan Task 18): a DataTable whose first cell is the account's checkbox
 * (name, ID and why it cannot be ticked), its state as a chip, its
 * currency and time zone. An account that cannot be connected, or is
 * connected already (`connected` names the connection, `connectedLink`
 * goes there), cannot be ticked. A long list gets a search field and
 * shows at most 50 rows at once (ticked ones always); none shows an
 * empty state.
 */
export function AdAccountTable({
  accounts,
  selected,
  onToggle,
  disabled,
  connected = () => null,
  connectedHref = () => null,
  empty,
}: {
  accounts: readonly AppleAdsAccount[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  disabled: boolean;
  /** The name of the connection that reads an account already; else null. */
  connected?: (account: AppleAdsAccount) => string | null;
  /** That connection's page, when it is another one. */
  connectedHref?: (account: AppleAdsAccount) => string | null;
  /** The empty state's words, when the key reads no ad account. */
  empty: { title: string; description: string };
}) {
  const t = useT("connections.appleAds");
  const locale = useLocale();
  const [search, setSearch] = useState("");
  const base = useId();
  /** The id of a row's reason line, which describes its checkbox. */
  const reasonId = (account: AppleAdsAccount) => `${base}reason-${account.id}`;
  const needle = search.trim().toLocaleLowerCase();
  const matching = accounts.filter((account) =>
    `${account.name} ${account.id}`.toLocaleLowerCase().includes(needle),
  );
  const shown = matching.slice(0, SHOWN_AT_MOST);
  // A ticked account stays in view, whatever the search.
  for (const account of accounts)
    if (selected.has(account.id) && !shown.includes(account))
      shown.unshift(account);

  const reason = (account: AppleAdsAccount): string | null => {
    const name = connected(account);
    if (name !== null) return t("addAccountConnected", { name });
    return account.unselectable === "maps"
      ? t("notSelectableMaps")
      : account.unselectable === "role"
        ? t("notSelectableRole")
        : account.unselectable === "other"
          ? t("notSelectableOther")
          : null;
  };

  const columns: DataTableColumn<AppleAdsAccount>[] = [
    {
      id: "account",
      header: t("adAccount"),
      role: "primary",
      cell: (account) => {
        const why = reason(account);
        return (
          <Checkbox
            label={account.name}
            description={t("accountId", { id: account.id })}
            checked={selected.has(account.id) && why === null}
            {...(why !== null ? { "aria-describedby": reasonId(account) } : {})}
            disabled={disabled || why !== null}
            onCheckedChange={() => onToggle(account.id)}
          />
        );
      },
    },
    {
      id: "state",
      header: t("stateHeader"),
      role: "status",
      cell: (account) =>
        connected(account) !== null ? (
          <StatusChip tone="neutral">{t("stateConnected")}</StatusChip>
        ) : account.selectable ? (
          <StatusChip tone="ok">{t("stateOpen")}</StatusChip>
        ) : (
          <StatusChip tone="warning">{t("stateUnsupported")}</StatusChip>
        ),
    },
    {
      id: "currency",
      header: t("currency"),
      // "Currency" / "Währung" on one line.
      minWidth: 6,
      cell: (account) => account.currency ?? "—",
    },
    {
      id: "timeZone",
      header: t("timeZone"),
      priority: "low",
      minWidth: 8,
      cell: (account) => account.timeZone ?? "—",
    },
  ];

  let table: ReactNode = (
    <DataTable
      label={t("accountsLabel")}
      columns={columns}
      rows={shown}
      rowKey={(account) => account.id}
      // Why a row cannot be ticked, in full ink (a disabled checkbox is
      // dimmed), with the connection that reads it already.
      rowDetail={(account) => {
        const why = reason(account);
        if (why === null) return null;
        const href = connectedHref(account);
        const name = connected(account);
        return (
          <span className="flex min-w-0 flex-wrap gap-x-2 text-[13px] leading-5">
            <span id={reasonId(account)}>{why}</span>
            {href && name ? (
              <Link href={href}>{t("openConnection", { name })}</Link>
            ) : null}
          </span>
        );
      }}
      locale={locale}
      empty={
        accounts.length === 0 ? (
          <EmptyState
            icon="inbox"
            title={empty.title}
            description={empty.description}
          />
        ) : (
          <EmptyState icon="search" title={t("noMatch")} />
        )
      }
    />
  );
  if (accounts.length > SEARCH_FROM)
    table = (
      <>
        <Toolbar
          label={t("searchAccounts")}
          search={{
            value: search,
            onValueChange: setSearch,
            label: t("searchAccounts"),
            clearLabel: t("clearSearch"),
          }}
          count={t("accountCount", {
            shown: matching.length,
            count: accounts.length,
          })}
        />
        {table}
        {matching.length > SHOWN_AT_MOST ? (
          <p role="status" className="m-0 text-sm text-ink-muted">
            {t("moreAccounts", {
              shown: SHOWN_AT_MOST,
              count: matching.length,
            })}
          </p>
        ) : null}
      </>
    );
  return <div className="flex min-w-0 flex-col gap-3">{table}</div>;
}
