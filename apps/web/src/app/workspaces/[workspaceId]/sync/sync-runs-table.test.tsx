// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";
import { sourcesDe } from "@/messages/sources/de";
import { sourcesEn } from "@/messages/sources/en";

import { DEFAULT_SYNC_FILTERS, type SyncFilters } from "./sync-filters";
import { SyncRunsTable } from "./sync-runs-table";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => "/workspaces/w1/sync",
  useSearchParams: () => new URLSearchParams(),
}));

function empty(range: SyncFilters["range"], locale: "en" | "de" = "en") {
  const box = document.createElement("div");
  box.innerHTML = renderI18n(
    <SyncRunsTable
      workspaceId="w1"
      runs={[]}
      filters={{ ...DEFAULT_SYNC_FILTERS, range }}
      total={0}
      pageSize={25}
      state={{ kind: "runs", filtered: false }}
    />,
    locale,
  );
  return box.querySelector('[data-slot="data-table-empty"]')?.textContent ?? "";
}

describe("SyncRunsTable with no runs in the period", () => {
  it("suggests a longer period while there is one", () => {
    const t = sourcesEn.sources.syncHealth;
    expect(empty("24h")).toContain(t.noRunsDescription);
    expect(empty("7d")).toContain(t.noRunsDescription);
  });

  it("does not suggest a longer period for the longest one", () => {
    for (const [locale, t] of [
      ["en", sourcesEn.sources.syncHealth],
      ["de", sourcesDe.sources.syncHealth],
    ] as const) {
      const text = empty("30d", locale);
      expect(text).toContain(t.noRunsTitle);
      expect(text).toContain(t.noRunsLongestDescription);
      expect(text).not.toContain(t.noRunsDescription);
    }
  });
});
