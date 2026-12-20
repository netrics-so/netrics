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
 * Every card leads to its template (spec "Templates"). A template whose
 * source the workspace does not have yet says so on the card (the badge
 * "Needs a source", a line naming what to add); its own first step links
 * into Add source. A source whose setup is unfinished cannot be installed
 * from (the install endpoints answer 409 connection_setup_pending), so it
 * does not count: the card says "Finish setting up {source} first", and
 * the template's page lists that source with its "Finish setup" link.
 * When the sources could not be read, every card is as usual and a
 * Banner says what could not be checked, with Try again. A role that may
 * not start dashboards sees every card disabled with the reason inside.
 */

export type TemplateCardKind =
  "stores" | "developer" | "overview" | "brand" | "blank";

const ICONS: Record<TemplateCardKind, IconName> = {
  stores: "activity",
  developer: "build",
  overview: "dashboard",
  brand: "palette",
  blank: "plus",
};

/** A source of the workspace, as the cards need it. */
export type TemplateSource = {
  connectorId: string;
  name: string;
  setupPending: boolean;
};

/**
 * Whether the workspace has a source a template can start from: one of
 * its connectors, set up ("ready"); only unfinished ones (`pending`, the
 * first one's name); none ("missing"). Null: the template needs none.
 */
export function sourceState(
  kind: TemplateCardKind,
  sources: readonly TemplateSource[],
): "ready" | "missing" | { pending: string } | null {
  if (kind === "blank") return null;
  const fits = (source: TemplateSource) =>
    kind === "stores"
      ? (STORE_CONNECTORS as readonly string[]).includes(source.connectorId)
      : kind === "developer"
        ? (DEVELOPER_TEMPLATE_CONNECTORS as readonly string[]).includes(
            source.connectorId,
          )
        : true;
  const relevant = sources.filter(fits);
  if (relevant.some((source) => !source.setupPending)) return "ready";
  return relevant[0] ? { pending: relevant[0].name } : "missing";
}

export type TemplateCardsProps = {
  workspaceId: string;
  /** The workspace's sources (every project); null: they could not be read. */
  sources: readonly TemplateSource[] | null;
  /** What the role may start (the install pages' own permissions). */
  can: { stores: boolean; developer: boolean; create: boolean };
  /** Why a card is disabled for a role that may not start it. */
  reason: string;
  /**
   * How many installs of each portfolio the workspace has; null: its list
   * could not be read (no count is shown then, rather than a wrong one).
   */
  installed: { stores: number | null; developer: number | null };
};

export function TemplateCards({
  workspaceId,
  sources,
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
    kind: TemplateCardKind;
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
      {sources === null ? (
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
          const state = sources === null ? null : sourceState(kind, sources);
          // The line under the title says what it reads; while no source
          // can start it, what to do first, with a warning badge. A
          // portfolio says how often it is installed.
          const count =
            kind === "stores" || kind === "developer" ? installed[kind] : null;
          const badges =
            state === "missing" ? (
              <StatusChip tone="warning">{t("cards.needsSource")}</StatusChip>
            ) : state !== null && typeof state === "object" ? (
              <StatusChip tone="warning">{t("cards.setupPending")}</StatusChip>
            ) : count ? (
              <StatusChip tone="neutral">
                {t("cards.installed", { count })}
              </StatusChip>
            ) : null;
          const description =
            kind === "blank"
              ? t("cards.blank.description")
              : state === "missing"
                ? t(`cards.${kind}.connectFirst`)
                : state !== null && typeof state === "object"
                  ? t("cards.finishSetup", { source: state.pending })
                  : t(`cards.${kind}.description`);
          return (
            <CardLink
              key={kind}
              className="w-full"
              data-template={kind}
              render={<Link href={href} />}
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
