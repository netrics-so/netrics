"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import type {
  StoreTemplateOptions,
  StoreTemplateProducts,
  StoreTemplateScope,
} from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import {
  Breadcrumb,
  PageHeader,
  type PageActions,
} from "@netrics/ui/components/page-header";
import { PageState } from "@netrics/ui/components/page-state";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { RouteTabs } from "@/components/page/route-tabs";
import { ApiError, apiErrorMessage } from "@/lib/api";
import {
  INSTALL_TABS,
  installedAppPortfolioHref,
  templatesHref,
  type InstallTab,
} from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import type { UpdateAction } from "@/lib/store-updates";

import { TONES } from "../../../templates/installs-table";
import type { InstallStatus } from "../../../templates/install-rows";
import { AppsTab } from "./apps-tab";
import { IdentityTab } from "./identity-tab";
import { ProductsTab } from "./products-tab";

export type { InstallTab } from "@/lib/build-links";

/** A read that failed, as the page passes it on (status and code only). */
export type ReadFailure = { status: number; code: string };

/**
 * The shown tab's data, read by the server page for that tab alone; a
 * read that failed is that tab's error, the other tabs still work.
 */
export type InstallTabData =
  | {
      tab: "apps";
      read:
        | { scope: StoreTemplateScope; options: StoreTemplateOptions }
        | { error: ReadFailure };
    }
  | {
      tab: "products";
      read:
        | {
            products: StoreTemplateProducts;
            /** The dashboard shows one app: its links stay as they are here. */
            fixedApp: boolean;
            /** Source names by id (empty when they could not be read). */
            accounts: Record<string, string>;
          }
        | { error: ReadFailure };
    }
  | {
      tab: "identity";
      read: { products: StoreTemplateProducts } | { error: ReadFailure };
    };

/** Why the apps cannot change now; the page's one Banner says it. */
export type InstallNote =
  "updateFirst" | "inProgress" | "unavailable" | "appsFollow" | null;

export type InstalledPageProps = {
  workspaceId: string;
  install: {
    requestId: string;
    name: string;
    status: InstallStatus;
    /** What the install's update calls for (updateAction); null: nothing. */
    updateAction: UpdateAction | null;
    /** The update to review or carry on; null without one. */
    updateHref: string | null;
    /** The install's dashboard; null when it has none. */
    dashboardHref: string | null;
  };
  note: InstallNote;
  data: InstallTabData;
  /** The role may finish a source's setup ("Finish setting up"). */
  canFixSources: boolean;
};

/*
 * An installed App Portfolio (stage 3, plan Task 24; spec "An installed
 * App Portfolio"): the detail page with link tabs at one URL,
 * `?install=<requestId>&tab=apps|products|identity` (Apps without `tab`;
 * an unknown tab shows Apps).
 *
 * PageHeader: back to Templates, the install's name, its status chip as
 * the Templates table shows it, "Review update" or "Continue update" as
 * its primary action while its update calls for one (updateAction, the
 * rule of every place that offers an update), "Open dashboard" in its
 * menu. One Banner says what holds the apps (an update first, one under
 * way, an install that cannot change) or that the app slides follow an
 * update. Then RouteTabs and the shown tab, each one form with its own
 * Save and leave guard; only the shown tab is mounted, so nothing couples
 * them. A tab switch with unsaved work asks through that tab's guard
 * (Stay keeps it; Leave drops it and shows the other tab).
 *
 * A tab whose data could not be read is its own PageState at heading
 * level 2, under the tabs (the identity's row limit, #708, says so in
 * words); the other tabs work.
 */
export function InstalledPage({
  workspaceId,
  install,
  note,
  data,
  canFixSources,
}: InstalledPageProps) {
  const t = useT("installedPortfolio");
  const status = useT("templatesPage");
  const updates = useT("storeUpdate");
  const locale = useLocale();
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const tab: InstallTab = data.tab;

  const action = install.updateAction;
  const primaryAction =
    action && install.updateHref ? (
      <Button icon="refresh" asChild>
        <Link href={install.updateHref}>{updates(`actions.${action}`)}</Link>
      </Button>
    ) : undefined;
  const menuActions: PageActions = install.dashboardHref
    ? [
        {
          label: t("openDashboard"),
          icon: "dashboard",
          render: <Link href={install.dashboardHref} />,
        },
      ]
    : [];

  const failed = (failure: ReadFailure) => (
    <PageState
      kind="error"
      headingLevel={2}
      title={t(`loadFailed.${tab}`)}
      description={
        failure.code === "data_source_row_limit"
          ? t("tooLarge")
          : apiErrorMessage(new ApiError(failure.status, failure.code), locale)
      }
      action={
        <Button
          icon="refresh"
          loading={retrying}
          onClick={() => startRetry(() => router.refresh())}
        >
          {t("retry")}
        </Button>
      }
    />
  );

  const locked =
    note === "updateFirst" || note === "inProgress" || note === "unavailable"
      ? t(`banner.${note}`)
      : null;

  return (
    <Page width="full">
      <PageHeader
        breadcrumb={
          <Breadcrumb
            label={t("breadcrumbLabel")}
            items={[
              <Link key="templates" href={templatesHref(workspaceId)}>
                {t("templates")}
              </Link>,
            ]}
          />
        }
        title={install.name}
        status={
          <StatusChip tone={TONES[install.status]}>
            {status(`status.${install.status}`)}
          </StatusChip>
        }
        primaryAction={primaryAction}
        menuActions={menuActions}
        moreLabel={t("moreActions")}
      />
      {note ? (
        <Banner
          tone={
            note === "unavailable"
              ? "error"
              : note === "appsFollow"
                ? "info"
                : "warning"
          }
          title={t(`banner.${note}`)}
          data-testid="install-note"
        />
      ) : null}
      <RouteTabs
        label={t("tabsLabel")}
        current={tab}
        tabs={INSTALL_TABS.map((each) => ({
          tab: each,
          label: t(`tabs.${each}`),
          href: installedAppPortfolioHref(workspaceId, install.requestId, each),
          loading: t("tabLoading", { tab: t(`tabs.${each}`) }),
        }))}
      />
      {data.tab === "apps" ? (
        "error" in data.read ? (
          failed(data.read.error)
        ) : (
          <AppsTab
            workspaceId={workspaceId}
            requestId={install.requestId}
            scope={data.read.scope}
            options={data.read.options}
            locked={locked}
            canFixSources={canFixSources}
          />
        )
      ) : data.tab === "products" ? (
        "error" in data.read ? (
          failed(data.read.error)
        ) : (
          <ProductsTab
            workspaceId={workspaceId}
            requestId={install.requestId}
            products={data.read.products}
            accounts={data.read.accounts}
            fixedApp={data.read.fixedApp}
          />
        )
      ) : "error" in data.read ? (
        failed(data.read.error)
      ) : (
        <IdentityTab
          workspaceId={workspaceId}
          requestId={install.requestId}
          products={data.read.products}
        />
      )}
    </Page>
  );
}
