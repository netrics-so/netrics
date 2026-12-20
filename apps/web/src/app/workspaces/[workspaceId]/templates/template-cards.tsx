"use client";

import { DEVELOPER_TEMPLATE_CONNECTORS } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { CardLink } from "@netrics/ui/components/card";
import { CardGrid } from "@netrics/ui/components/card-grid";
import { Icon, type IconName } from "@netrics/ui/components/icon";
import { Section } from "@netrics/ui/components/section";
import { StatusChip } from "@netrics/ui/components/status-chip";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import {
  addSourceHref,
  appPortfolioHref,
  developerPortfolioHref,
  newDashboardHref,
} from "@/lib/build-links";
import { STORE_CONNECTORS } from "@/lib/developer-products";
import { useT } from "@/lib/i18n/client";

/*
 * "Start from a template" on the Templates index (spec "Templates"): a
 * grid of CardLinks, one per way to start a dashboard. The App Portfolio
 * and the Developer Portfolio lead to their install pages, Overview,
 * Brand and Blank to the create flyout on their own choice. Each card's
 * line says what it reads; a portfolio's badge how often it is installed.
 *
 * A template whose source the workspace does not have yet says so (the
 * badge "Needs a source", a line naming what to add) and leads to Add
 * source: the card is the way to the fix, never silently disabled. When the sources
 * could not be read, every card leads to its template as usual and a
 * Banner says what could not be checked, with Try again. A role that may
 * not start dashboards sees every card disabled with the reason inside.
 */

type Kind = "stores" | "developer" | "overview" | "brand" | "blank";

const ICONS: Record<Kind, IconName> = {
  stores: "activity",
  developer: "build",
  overview: "dashboard",
  brand: "palette",
  blank: "plus",
};

/** Whether the workspace has what a template reads; null: it needs nothing. */
function sourceMet(kind: Kind, connectors: readonly string[]): boolean | null {
  switch (kind) {
    case "stores":
      return connectors.some((id) =>
        (STORE_CONNECTORS as readonly string[]).includes(id),
      );
    case "developer":
      return connectors.some((id) =>
        (DEVELOPER_TEMPLATE_CONNECTORS as readonly string[]).includes(id),
      );
    case "overview":
    case "brand":
      return connectors.length > 0;
    case "blank":
      return null;
  }
}

export type TemplateCardsProps = {
  workspaceId: string;
  /** The connector of each of the workspace's sources; null: unread. */
  connectors: readonly string[] | null;
  /** What the role may start (the install pages' own permissions). */
  can: { stores: boolean; developer: boolean; create: boolean };
  /** Why a card is disabled for a role that may not start it. */
  reason: string;
  /** How many installs of each portfolio the workspace has. */
  installed: { stores: number; developer: number };
};

export function TemplateCards({
  workspaceId,
  connectors,
  can,
  reason,
  installed,
}: TemplateCardsProps) {
  const t = useT("templatesPage");
  const storesT = useT("storeTemplate");
  const developerT = useT("developerTemplate");
  const router = useRouter();
  const [retrying, startRetry] = useTransition();

  const cards: {
    kind: Kind;
    title: string;
    href: string;
    allowed: boolean;
  }[] = [
    {
      kind: "stores",
      title: storesT("title"),
      href: appPortfolioHref(workspaceId),
      allowed: can.stores,
    },
    {
      kind: "developer",
      title: developerT("title"),
      href: developerPortfolioHref(workspaceId),
      allowed: can.developer,
    },
    {
      kind: "overview",
      title: t("cards.overview.title"),
      href: newDashboardHref(workspaceId, "overview"),
      allowed: can.create,
    },
    {
      kind: "brand",
      title: t("cards.brand.title"),
      href: newDashboardHref(workspaceId, "brand"),
      allowed: can.create,
    },
    {
      kind: "blank",
      title: t("cards.blank.title"),
      href: newDashboardHref(workspaceId, "blank"),
      allowed: can.create,
    },
  ];

  return (
    <Section title={t("start.title")}>
      {connectors === null ? (
        <Banner
          tone="info"
          title={t("sourcesUnread.title")}
          data-testid="sources-unread"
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
          {t("sourcesUnread.text")}
        </Banner>
      ) : null}
      {/* Two columns on a tablet, as every card grid (owner, 2026-12-20). */}
      <CardGrid label={t("start.label")} minColumnWidth="small">
        {cards.map(({ kind, title, href, allowed }) => {
          const met = connectors === null ? null : sourceMet(kind, connectors);
          // The line under the title says what it reads; while that is
          // missing, what to add (the card leads there), with a warning.
          // A portfolio says how often it is installed.
          const missing = met === false && kind !== "blank";
          const count =
            kind === "stores" || kind === "developer" ? installed[kind] : 0;
          const badges = missing ? (
            <StatusChip tone="warning">{t("cards.needsSource")}</StatusChip>
          ) : count > 0 ? (
            <StatusChip tone="neutral">
              {t("cards.installed", { count })}
            </StatusChip>
          ) : null;
          const description =
            kind === "blank"
              ? t("cards.blank.description")
              : missing
                ? t(`cards.${kind}.connectFirst`)
                : t(`cards.${kind}.description`);
          return (
            <CardLink
              key={kind}
              className="w-full"
              data-template={kind}
              render={
                <Link
                  href={met === false ? addSourceHref(workspaceId) : href}
                />
              }
              icon={<Icon name={ICONS[kind]} size={20} />}
              title={title}
              description={description}
              {...(badges ? { badges } : {})}
              {...(allowed ? {} : { disabled: true, disabledReason: reason })}
            />
          );
        })}
      </CardGrid>
    </Section>
  );
}

/** "Start from a template" while the page loads: skeleton cards. */
export function TemplateCardsSkeleton() {
  const t = useT("templatesPage");
  return (
    <Section title={t("start.title")}>
      <CardGrid
        label={t("start.label")}
        minColumnWidth="small"
        loading
        loadingCards={5}
      >
        {[]}
      </CardGrid>
    </Section>
  );
}
