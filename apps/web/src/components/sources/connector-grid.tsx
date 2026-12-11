"use client";

import Link from "next/link";

import type {
  ConnectorCatalogEntry,
  ConnectorCategory,
} from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { CardLink } from "@netrics/ui/components/card";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Icon } from "@netrics/ui/components/icon";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { ConnectorMark } from "@/components/data-area/connector-mark";
import { searchKey } from "@/components/data-area/search-key";
import { ShallowLink } from "@/components/data-area/shallow-link";
import { useLocale, useT } from "@/lib/i18n/client";
import { unavailableCopy } from "@/lib/oauth-connection";
import type { ConnectorStanding } from "@/lib/sources";

/** Every category, or one of the catalogue's. */
export type CategoryFilter = ConnectorCategory | "all";

/**
 * The connectors a search and a category leave: the search matches the
 * name and the one-line description (case, width and "ß" aside, as the
 * Data area's other lists search), the category the connector's.
 */
export function filterConnectors<
  T extends Pick<ConnectorCatalogEntry, "name" | "description" | "category">,
>(connectors: readonly T[], search: string, category: string): T[] {
  const words = searchKey(search).split(/\s+/).filter(Boolean);
  return connectors.filter(
    (connector) =>
      (category === "all" || connector.category === category) &&
      words.every((word) =>
        searchKey(`${connector.name} ${connector.description}`).includes(word),
      ),
  );
}

/** The grid: one column on phones, more as the window allows. */
const GRID =
  "m-0 grid list-none grid-cols-1 gap-3 p-0 phone:grid-cols-2 narrow:grid-cols-3 wide:grid-cols-4";

/**
 * Add source's connectors (plan Task 19), as cards: each one link to its
 * connect step, with the connector's mark, name, description (cut to two
 * lines, the whole text in its title and the link's name)
 * and, when the workspace already has sources of it, how many (and
 * whether one needs attention). A connector this instance cannot connect
 * is a card that says why, never a dead link. The search and category
 * come from the page's toolbar; a search that matches nothing offers to
 * clear the filters.
 *
 * The cards stay in the wizard (ShallowLink): the page keeps what was
 * typed for each connector, so the leave guard lets them pass.
 */
export function ConnectorGrid({
  connectors,
  standings,
  search,
  category,
  hrefFor,
  onClearFilters,
}: {
  connectors: readonly ConnectorCatalogEntry[];
  /** How each connector stands in this workspace, by connector id. */
  standings: Readonly<Record<string, ConnectorStanding>>;
  search: string;
  /** A category, or "all". */
  category: string;
  /** The connect step of a connector. */
  hrefFor: (connectorId: string) => string;
  /** Clears the search and the category ("Clear filters"). */
  onClearFilters: () => void;
}) {
  const t = useT("sources.addSource");
  const locale = useLocale();
  const shown = filterConnectors(connectors, search, category);

  if (shown.length === 0)
    return (
      <EmptyState
        icon="search"
        title={t("filteredTitle")}
        description={t("filteredDescription")}
        action={
          <Button variant="secondary" onClick={onClearFilters}>
            {t("clearFilters")}
          </Button>
        }
      />
    );

  return (
    <ul className={GRID} aria-label={t("gridLabel")}>
      {shown.map((connector) => {
        const standing = standings[connector.id];
        const standingText =
          standing && standing.connections > 0
            ? t(standing.attentionId ? "standingAttention" : "standing", {
                count: standing.connections,
              })
            : null;
        const chips = (
          <>
            {connector.preview ? (
              <StatusChip tone="neutral" title={t("previewDescription")}>
                {t("preview")}
              </StatusChip>
            ) : null}
            {standingText ? (
              // Cut in a narrow card: the whole text stays in its title.
              <StatusChip
                tone={standing?.attentionId ? "warning" : "ok"}
                title={standingText}
              >
                {standingText}
              </StatusChip>
            ) : null}
          </>
        );
        const trailing =
          connector.preview || standing?.connections ? (
            <span className="flex max-w-full min-w-0 flex-wrap items-center gap-1.5">
              {chips}
            </span>
          ) : undefined;
        return (
          <li key={connector.id} className="flex min-w-0">
            <CardLink
              className="w-full"
              render={<ShallowLink href={hrefFor(connector.id)} />}
              icon={
                <ConnectorMark name={connector.name} logo={connector.logo} />
              }
              title={connector.name}
              description={connector.description}
              descriptionLines={2}
              {...(trailing ? { trailing } : {})}
              {...(connector.unavailable
                ? {
                    disabledReason: unavailableCopy(
                      connector.unavailable,
                      locale,
                    ).summary,
                  }
                : !connector.available
                  ? { disabledReason: t("unavailable") }
                  : {})}
            />
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Custom APIs (milestone 13) beside the connectors: build one, or
 * connect one the workspace already has. Both leave the wizard for the
 * custom API pages, so the leave guard asks about a typed draft first.
 */
export function CustomApiCards({
  workspaceId,
  definitionCount,
}: {
  workspaceId: string;
  /** The workspace's custom API definitions. */
  definitionCount: number;
}) {
  const t = useT("sources.customApi");
  return (
    <ul className={GRID} aria-label={t("name")}>
      <li className="flex min-w-0">
        <CardLink
          className="w-full"
          render={<Link href={`/workspaces/${workspaceId}/custom-apis/new`} />}
          icon={<Icon name="build" size={18} />}
          title={t("buildName")}
          description={t("description")}
        />
      </li>
      {definitionCount > 0 ? (
        <li className="flex min-w-0">
          <CardLink
            className="w-full"
            render={<Link href={`/workspaces/${workspaceId}/custom-apis`} />}
            icon={<Icon name="api" size={18} />}
            title={t("connectExistingName")}
            description={t("connectExistingDescription", {
              count: definitionCount,
            })}
          />
        </li>
      ) : null}
    </ul>
  );
}
