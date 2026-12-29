"use client";

import { Card } from "@netrics/ui/components/card";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { Heading } from "@netrics/ui/components/heading";
import { IssueList } from "@netrics/ui/components/issue-list";
import { KeyValueList } from "@netrics/ui/components/key-value-list";

import { InstallFailedBanner } from "@/components/build/install-failed-banner";
import { useLocale, useT } from "@/lib/i18n/client";

import type { MissingItem } from "../install-steps";
import type { StoreInstall } from "../use-store-install";
import { groupAppsField, groupNameField } from "./products-step";
import { NAME_FIELD } from "./sources-step";

/** How the numbers are counted, in the order the review lists them. */
const DEFINITIONS = [
  "downloads",
  "proceeds",
  "ratings",
  "missing",
  "slides",
] as const;

/** The most app slides a dashboard has (12 slides with the overview). */
const APP_SLIDES = 11;

/** The control a missing item points at. */
export function missingTarget(item: MissingItem): string {
  return item.kind === "name"
    ? NAME_FIELD
    : item.kind === "groupName"
      ? groupNameField(item.groupId)
      : groupAppsField(item.groupId);
}

/*
 * Step 4, Review: every choice in one list (name, sources, what it
 * shows, the product links, the slides, with the warning for more than
 * 11 products), what creating it does (the dashboard and its data, no
 * screen changes, what can be undone), and how the numbers are counted.
 * "Before you create it" names each item still missing, each a link to
 * its field on its step. A failed install is said here, every choice
 * kept.
 */
export function ReviewStep({
  workspaceId,
  install,
  onReveal,
  onNewSetup,
}: {
  workspaceId: string;
  install: StoreInstall;
  /** Shows the step of an item's field before the focus moves there. */
  onReveal: (target: string) => void;
  /** A new setup (the wizard from its first step): Install another's. */
  onNewSetup: () => void;
}) {
  const t = useT("storeInstall");
  const locale = useLocale();
  const { state, missing, scopeApp, scopeGroup, warning } = install;
  const list = (items: string[]) =>
    new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
  const appName = (key: string) => {
    const app = install.apps.find((entry) => entry.key === key);
    return app ? `${app.name} (${app.account})` : key;
  };
  const name = state.name.trim();
  const shows =
    state.mode === "portfolio"
      ? t("scope.portfolio")
      : scopeGroup?.name.trim()
        ? t("review.showsProduct", { name: scopeGroup.name.trim() })
        : scopeApp
          ? `${scopeApp.name} (${scopeApp.account})`
          : "";
  const slideCount = Math.min(APP_SLIDES, install.productCount);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Heading>{t("review.title")}</Heading>
      {missing.length ? (
        <IssueList
          title={t("review.issues")}
          onReveal={onReveal}
          items={missing.map((item) => ({
            id: `${item.kind}-${item.step === "products" ? item.groupId : ""}`,
            label:
              item.kind === "name"
                ? t("review.issueName")
                : item.kind === "groupName"
                  ? t("review.issueGroupName", { index: item.index })
                  : item.kind === "groupShared"
                    ? t("review.issueGroupShared", { index: item.index })
                    : t("review.issueGroupApps", { index: item.index }),
            target: missingTarget(item),
          }))}
        />
      ) : null}
      {install.error ? (
        <InstallFailedBanner
          workspaceId={workspaceId}
          title={t("review.failed")}
          text={t("review.failedText", { reason: install.error })}
          reused={install.reusedRequest}
          onNewSetup={onNewSetup}
          labels={{
            openDashboards: t("review.openDashboards"),
            newSetup: t("review.newSetup"),
          }}
        />
      ) : null}
      <KeyValueList
        items={[
          {
            id: "name",
            term: t("review.facts.name"),
            value: name || "–",
          },
          {
            id: "sources",
            term: t("review.facts.sources"),
            value: list(install.chosen.map((connection) => connection.name)),
          },
          { id: "shows", term: t("review.facts.shows"), value: shows },
          {
            id: "links",
            term: t("review.facts.links"),
            value: state.groups.length ? (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {state.groups.map((group, at) => (
                  <li key={group.id}>
                    <span className="font-medium">
                      {group.name.trim() ||
                        t("products.card", { index: at + 1 })}
                    </span>
                    {group.keys.length
                      ? `: ${list(group.keys.map(appName))}`
                      : null}
                  </li>
                ))}
              </ul>
            ) : (
              t("review.facts.noLinks")
            ),
          },
          {
            id: "slides",
            term: t("review.facts.slides"),
            value:
              state.mode === "portfolio"
                ? t("review.slidesPortfolio", { count: slideCount })
                : t("review.slidesApp", { name: shows }),
            ...(warning
              ? { description: t("review.tooManyApps", warning) }
              : {}),
          },
        ]}
      />
      <Card title={t("review.creates")} headingLevel={3}>
        <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-sm leading-5 text-ink">
          <li>{t("review.createsDashboard", { name: name || "–" })}</li>
          <li>{t("review.createsScreens")}</li>
          <li>{t("review.createsUndo")}</li>
          <li>{t("review.allHistory")}</li>
        </ul>
      </Card>
      <Disclosure label={t("review.definitions")}>
        <ul className="m-0 flex list-disc flex-col gap-2 pl-5">
          {DEFINITIONS.filter(
            (key) => key !== "slides" || state.mode === "portfolio",
          ).map((key) => (
            <li key={key}>
              <span className="font-medium text-ink">
                {t(`definitionTerms.${key}`)}
              </span>
              {" · "}
              {t(`definitions.${key}`)}
            </li>
          ))}
        </ul>
      </Disclosure>
    </div>
  );
}
