"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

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
import { presentCategories, type ConnectorStanding } from "@/lib/sources";

/** Writes the search and category into the URL in place (no history). */
function replaceQuery(changes: Record<string, string | null>) {
  const next = new URLSearchParams(window.location.search);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null || value === "") next.delete(name);
    else next.set(name, value);
  }
  const query = next.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}`,
  );
}

/**
 * Add source, step 1 (plan Task 19): the connectors as a grid of cards
 * over the whole width, a search over name and description and a
 * category, both in the URL (`?q=`, `?category=`, replaced in place, so
 * typing leaves no history), then the custom API cards. A card is the
 * connector's connect step.
 */
export function StepChoose({
  workspaceId,
  connectors,
  standings,
  customApiDefinitionCount,
  hrefFor,
}: {
  workspaceId: string;
  connectors: readonly ConnectorCatalogEntry[];
  standings: Readonly<Record<string, ConnectorStanding>>;
  customApiDefinitionCount: number;
  hrefFor: (connectorId: string) => string;
}) {
  const t = useT("sources.addSource");
  const categoriesT = useT("sources.categories");
  const customApiT = useT("sources.customApi");
  const locale = useLocale();
  const params = useSearchParams();
  const categories = presentCategories(connectors);
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const [category, setCategory] = useState(() => {
    const asked = params.get("category");
    return asked && (categories as string[]).includes(asked) ? asked : "all";
  });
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
            onValueChange: (value) => {
              setSearch(value);
              replaceQuery({ q: value });
            },
            label: t("searchLabel"),
            placeholder: t("searchPlaceholder"),
            clearLabel: t("clearSearch"),
          }}
          filters={
            categories.length > 1 ? (
              <Select
                aria-label={t("categoryLabel")}
                value={category}
                onValueChange={(value) => {
                  setCategory(value);
                  replaceQuery({ category: value === "all" ? null : value });
                }}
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
          onClearFilters={() => {
            setSearch("");
            setCategory("all");
            replaceQuery({ q: null, category: null });
          }}
        />
      </div>
      <Section title={customApiT("name")}>
        <CustomApiCards
          workspaceId={workspaceId}
          definitionCount={customApiDefinitionCount}
        />
      </Section>
    </div>
  );
}
