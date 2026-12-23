"use client";

import Link from "next/link";
import { useTransition } from "react";

import type {
  StoreTemplateOptions,
  StoreTemplateProducts,
  StoreTemplateScope,
} from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import {
  Breadcrumb,
  PageHeader,
  type PageActions,
} from "@netrics/ui/components/page-header";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { PageState } from "@netrics/ui/components/page-state";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { RouteTabs } from "@/components/page/route-tabs";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { ApiError, apiErrorMessage } from "@/lib/api";
import {
  INSTALL_TABS,
  appPortfolioHref,
  installedAppPortfolioHref,
  templatesHref,
  type InstallTab,
} from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import type { UpdateAction } from "@/lib/store-updates";

import { TONES } from "../../../templates/installs-table";
import type { InstallStatus } from "../../../templates/install-rows";
import { AppsTab } from "./apps-tab";
import { BannerSlot, PageNoteSlot, type PageNote } from "./banner-slot";
import { IdentityTab } from "./identity-tab";
import { locksApps, type InstallNote } from "./install-note";
import { ProductsTab } from "./products-tab";

export type { InstallTab } from "@/lib/build-links";

/**
 * Not read: the install cannot change at all (`unavailable`, no
 * baseline), and the server refuses every tab's read and save for it.
 */
export type Held = { held: true };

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
        | { error: ReadFailure }
        | Held;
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
        | { error: ReadFailure }
        | Held;
    }
  | {
      tab: "identity";
      read: { products: StoreTemplateProducts } | { error: ReadFailure } | Held;
    };

export type { InstallNote } from "./install-note";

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
 * menu. Then RouteTabs and the shown tab, each one form with its own
 * Save and leave guard; only the shown tab is mounted, so nothing couples
 * them. A tab switch with unsaved work asks through that tab's guard
 * (Stay keeps it; Leave drops it and shows the other tab).
 *
 * A tab whose data could not be read is its own PageState at heading
 * level 2, under the tabs (the identity's row limit, #708, says so in
 * words); the other tabs work.
 *
 * The page has one Banner (banner-slot.tsx, with its priority): each tab
 * renders the slot first, the page's note (installNote: what holds the
 * apps, or that the app slides follow an update) unless the tab has a
 * Banner of its own that needs the person now; the note then follows as
 * one quiet line. Products and Identity stay open under every note: the
 * server holds only a change of apps.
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
  const refreshRoute = useRouteRefresh();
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

  const noteView: PageNote = note
    ? {
        tone:
          note === "unavailable"
            ? "error"
            : note === "appsFollow"
              ? "info"
              : "warning",
        title: t(`banner.${note}`),
      }
    : null;
  // Above the tabs: what concerns the whole page. The Apps tab's lock
  // concerns that tab alone (banner-slot.tsx).
  const appsOnly = locksApps(note) && note !== "unavailable";
  const pageNote = appsOnly ? null : noteView;
  const appsNote = appsOnly ? noteView : null;

  // Held for a standing reason (no baseline): what holds it and the way
  // on, never a Try again that cannot succeed.
  const held = (
    <EmptyState
      icon="lock"
      title={t(`held.${tab}`)}
      description={t("held.description")}
      action={
        <Button variant="secondary" icon="plus" asChild>
          <Link href={appPortfolioHref(workspaceId)}>{t("held.install")}</Link>
        </Button>
      }
    />
  );

  const failed = (failure: ReadFailure) =>
    failure.code === "store_template_baseline_unavailable" ? (
      held
    ) : (
      <>
        {tab === "apps" ? <BannerSlot note={appsNote} /> : null}
        <PageState
          kind="error"
          headingLevel={2}
          title={t(`loadFailed.${tab}`)}
          description={
            failure.code === "data_source_row_limit"
              ? t("tooLarge")
              : apiErrorMessage(
                  new ApiError(failure.status, failure.code),
                  locale,
                )
          }
          action={
            <Button
              icon="refresh"
              loading={retrying}
              onClick={() => startRetry(() => refreshRoute())}
            >
              {t("retry")}
            </Button>
          }
        />
      </>
    );

  const locked = appsNote ? appsNote.title : null;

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
      <PageNoteSlot note={pageNote}>
        <RouteTabs
          label={t("tabsLabel")}
          current={tab}
          tabs={INSTALL_TABS.map((each) => ({
            tab: each,
            label: t(`tabs.${each}`),
            href: installedAppPortfolioHref(
              workspaceId,
              install.requestId,
              each,
            ),
            loading: t("tabLoading", { tab: t(`tabs.${each}`) }),
          }))}
        />
        {"held" in data.read ? (
          held
        ) : data.tab === "apps" ? (
          "error" in data.read ? (
            failed(data.read.error)
          ) : (
            <AppsTab
              workspaceId={workspaceId}
              requestId={install.requestId}
              scope={data.read.scope}
              options={data.read.options}
              locked={locked}
              note={appsNote}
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
      </PageNoteSlot>
    </Page>
  );
}
