"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";

import type {
  ConnectionDetail,
  SharedKeyResourcesResponse,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";

import {
  LoadErrorBanner,
  errorDetail,
  failureDetail,
  type ErrorDetail,
} from "@/components/page/load-error-banner";
import {
  apiErrorMessage,
  createSharedKeyConnections,
  listSharedKeyResources,
} from "@/lib/api";
import { appleAdsAccountConfig, appleAdsAccounts } from "@/lib/apple-ads";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { inProject } from "@/lib/project-scope";
import { useSourcesChanged } from "@/lib/sources-changed";

import { AdAccountTable } from "../ad-account-table";

interface AddAdAccountPanelProps {
  workspaceId: string;
  connectionId: string;
  /**
   * The user's active project: the new connections start in it (#573);
   * under "All projects" they join the lending connection's project.
   */
  projectId?: string | null;
}

/**
 * "Add another ad account" on an Apple Ads connection's Settings (#395,
 * plan Task 18), one Card (`#add-ad-account`): the ad accounts the stored
 * key reads, listed by the API with that key (the key never reaches the
 * browser), in a table where those this workspace has connected already
 * cannot be ticked; the chosen ones become connections with the same key
 * in one request, all or none. They then share the key with this
 * connection. A failed listing says what to do; ticked accounts not yet
 * added ask before the page is left.
 */
export function AddAdAccountPanel({
  workspaceId,
  connectionId,
  projectId = null,
}: AddAdAccountPanelProps) {
  const locale = useLocale();
  const t = useT("connections.appleAds");
  const common = useT("common");
  const sourcesChanged = useSourcesChanged();
  const [listed, setListed] = useState<SharedKeyResourcesResponse | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<"list" | "create" | null>(null);
  const busy = useRef(false);
  // A failed listing, with what the server said (null: it said nothing).
  const [listError, setListError] = useState<{
    detail: ErrorDetail | null;
  } | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [added, setAdded] = useState<ConnectionDetail[]>([]);
  const leaveDialog = useLeaveGuard(selected.size > 0, common("leaveUnsaved"), {
    history: true,
  });

  const accounts = useMemo(
    () => (listed?.check.ok ? appleAdsAccounts(listed.resources) : []),
    [listed],
  );
  const connected = useMemo(
    () =>
      new Map(
        (listed?.connected ?? []).map((entry) => [entry.resourceId, entry]),
      ),
    [listed],
  );
  const open = accounts.filter(
    (account) => account.selectable && !connected.has(account.id),
  );
  const chosen = open.filter((account) => selected.has(account.id));

  async function onList() {
    if (busy.current) return;
    busy.current = true;
    setListError(null);
    setCreateError(null);
    setAdded([]);
    setPending("list");
    try {
      const result = await listSharedKeyResources(workspaceId, connectionId);
      setSelected(new Set());
      if (result.check.ok) {
        setListed(result);
      } else {
        setListed(null);
        setListError({
          detail: result.check.message
            ? failureDetail(
                { code: result.check.code, message: result.check.message },
                locale,
              )
            : null,
        });
      }
    } catch (cause) {
      setListed(null);
      setListError({ detail: errorDetail(cause, locale) });
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  async function onCreate() {
    if (busy.current) return;
    setCreateError(null);
    if (chosen.length === 0) {
      setCreateError(t("selectAccount"));
      return;
    }
    busy.current = true;
    setPending("create");
    try {
      const { connections } = await createSharedKeyConnections(
        workspaceId,
        connectionId,
        inProject(
          {
            connections: chosen.map((account) => ({
              name: t("connectionName", { account: account.name }).slice(
                0,
                100,
              ),
              config: appleAdsAccountConfig(account),
            })),
          },
          projectId,
        ),
      );
      setAdded(connections);
      setListed(null);
      setSelected(new Set());
      // The page's "shared with" lines now name the new connections.
      sourcesChanged();
    } catch (cause) {
      setCreateError(apiErrorMessage(cause, locale));
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  function toggle(id: string) {
    setCreateError(null);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function cancel() {
    setListed(null);
    setSelected(new Set());
    setCreateError(null);
  }

  return (
    <Card
      id="add-ad-account"
      title={t("addAccountTitle")}
      description={t("addAccountIntro")}
      headingLevel={2}
    >
      {added.length > 0 ? (
        <Banner
          tone="info"
          role="status"
          title={t("addAccountAdded", { count: added.length })}
        >
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {added.map((connection) => (
              <li key={connection.id} className="min-w-0 break-words">
                <Link
                  href={`/workspaces/${workspaceId}/connections/${connection.id}`}
                >
                  {connection.name}
                </Link>
              </li>
            ))}
          </ul>
        </Banner>
      ) : null}

      {listed?.check.ok ? (
        <>
          <p className="m-0 text-sm" role="status">
            {t("addAccountFound", { count: accounts.length })}
          </p>
          <AdAccountTable
            accounts={accounts}
            selected={selected}
            onToggle={toggle}
            disabled={pending !== null}
            connected={(account) =>
              connected.get(account.id)?.connectionName ?? null
            }
            connectedHref={(account) => {
              const entry = connected.get(account.id);
              return entry && entry.connectionId !== connectionId
                ? `/workspaces/${workspaceId}/connections/${entry.connectionId}`
                : null;
            }}
            empty={{
              title: t("noAccounts"),
              description: t("noAccountsDescription"),
            }}
          />
          {accounts.length > 0 && open.length === 0 ? (
            <Banner tone="info" title={t("addAccountNone")} />
          ) : null}
          {createError ? (
            <Banner tone="error" role="alert" title={t("addFailed")}>
              {createError}
            </Banner>
          ) : null}
          <Actions>
            <Button
              variant="secondary"
              disabled={pending === "create"}
              onClick={cancel}
            >
              {common("cancel")}
            </Button>
            {open.length > 0 ? (
              <Button
                loading={pending === "create"}
                disabled={chosen.length === 0}
                {...(chosen.length === 0
                  ? { disabledReason: t("selectAccount") }
                  : {})}
                onClick={() => void onCreate()}
              >
                {t("addAccountCreate", { count: Math.max(chosen.length, 1) })}
              </Button>
            ) : null}
          </Actions>
        </>
      ) : (
        <>
          {listError ? (
            <LoadErrorBanner
              alert
              title={t("listFailed")}
              description={t("listFailedDescription")}
              detail={listError.detail}
            />
          ) : null}
          <Actions>
            <Button
              variant="secondary"
              loading={pending === "list"}
              onClick={() => void onList()}
            >
              {t("addAccountButton")}
            </Button>
          </Actions>
        </>
      )}
      {leaveDialog}
    </Card>
  );
}
