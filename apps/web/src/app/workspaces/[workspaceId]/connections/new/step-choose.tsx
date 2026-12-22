"use client";

import type { ConnectorCatalogEntry } from "@netrics/contracts";
import { Section } from "@netrics/ui/components/section";
import { Select } from "@netrics/ui/components/select";
import { Toolbar } from "@netrics/ui/components/toolbar";

import {
  ConnectorGrid,
  CustomApiCards,
  filterConnectors,
} from "@/components/sources/connector-grid";
import { useLocale, useT } from "@/lib/i18n/client";
import { replacePageState } from "@/lib/leave-guard";
import { presentCategories, type ConnectorStanding } from "@/lib/sources";

/**
 * Add source, step 1 (plan Task 19): the connectors as a grid of cards
 * over the whole width, a search over name and description and a
 * category, both in the URL (`?q=`, `?category=`, replaced in place with
 * replacePageState, so typing leaves no history) and kept by the wizard,
 * which carries them back into choose's links. Then the custom API cards. A card is the
 * connector's connect step.
 */
export function StepChoose({
  workspaceId,
  connectors,
  standings,
  customApiDefinitionCount,
  hrefFor,
  search,
  category: asked,
  onFiltersChange,
}: {
  workspaceId: string;
  connectors: readonly ConnectorCatalogEntry[];
  standings: Readonly<Record<string, ConnectorStanding>>;
  customApiDefinitionCount: number;
  hrefFor: (connectorId: string) => string;
  search: string;
  /** A category, or "all"; one not present here counts as "all". */
  category: string;
  onFiltersChange: (filters: { q: string; category: string }) => void;
}) {
  const t = useT("sources.addSource");
  const categoriesT = useT("sources.categories");
  const customApiT = useT("sources.customApi");
  const locale = useLocale();
  const categories = presentCategories(connectors);
  const category = (categories as string[]).includes(asked) ? asked : "all";
  function change(q: string, next: string) {
    onFiltersChange({ q, category: next });
    // In place (typing leaves no history), keeping the leave guard's
    // extra entry its own when the page stands on it.
    const query = new URLSearchParams(window.location.search);
    if (q.trim()) query.set("q", q);
    else query.delete("q");
    if (next === "all") query.delete("category");
    else query.set("category", next);
    const rest = query.toString();
    replacePageState(`${window.location.pathname}${rest ? `?${rest}` : ""}`);
  }
  const number = new Intl.NumberFormat(locale);
  const shown = filterConnectors(connectors, search, category).length;
  const filtered = search.trim() !== "" || category !== "all";

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <div className="flex min-w-0 flex-col gap-4">
        <Toolbar
          label={t("toolbarLabel")}
          search={{
            value: search,
            onValueChange: (value) => change(value, category),
            label: t("searchLabel"),
            placeholder: t("searchPlaceholder"),
            clearLabel: t("clearSearch"),
          }}
          filters={
            categories.length > 1 ? (
              <Select
                aria-label={t("categoryLabel")}
                value={category}
                onValueChange={(value) => change(search, value)}
                options={(["all", ...categories] as const).map((value) => ({
                  value,
                  label: categoriesT(value),
                }))}
              />
            ) : undefined
          }
          count={
            filtered
              ? t("countOf", {
                  shown: number.format(shown),
                  total: number.format(connectors.length),
                })
              : t("count", { count: connectors.length })
          }
        />
        <ConnectorGrid
          connectors={connectors}
          standings={standings}
          search={search}
          category={category}
          hrefFor={hrefFor}
          onClearFilters={() => change("", "all")}
        />
      </div>
      <Section title={customApiT("name")} description={customApiT("access")}>
        <CustomApiCards
          workspaceId={workspaceId}
          definitionCount={customApiDefinitionCount}
        />
      </Section>
    </div>
  );
}
