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

const RUN = {
  id: "00000000-0000-4000-8000-000000000001",
  mode: "incremental",
  status: "failed",
  requestedFrom: "2026-03-01T00:00:00.000Z",
  requestedTo: "2026-03-02T00:00:00.000Z",
  cursorBefore: null,
  cursorAfter: null,
  attempt: 1,
  startedAt: "2026-03-02T00:00:00.000Z",
  finishedAt: "2026-03-02T00:00:04.000Z",
  errorClass: "auth",
  errorMessage: "The token was revoked by an administrator of the account",
  errorCode: null,
  observationsWritten: 0,
  connectionId: "00000000-0000-4000-8000-000000000002",
  connectionName: "Billing",
  connectorId: "demo",
  connectorName: "Demo",
} as const;

function table(locale: "en" | "de") {
  const box = document.createElement("div");
  box.innerHTML = renderI18n(
    <SyncRunsTable
      workspaceId="w1"
      runs={[
        RUN,
        {
          ...RUN,
          id: "00000000-0000-4000-8000-000000000003",
          status: "succeeded",
          errorClass: null,
          errorMessage: null,
        },
      ]}
      filters={DEFAULT_SYNC_FILTERS}
      total={2}
      pageSize={25}
      state={{ kind: "runs", filtered: false }}
    />,
    locale,
  );
  return box;
}

describe("SyncRunsTable errors (#1109)", () => {
  it("shows a failed run's whole error under its row, the provider's words marked English in German, and has no Error column", () => {
    for (const [locale, t] of [
      ["en", sourcesEn.sources.syncHealth],
      ["de", sourcesDe.sources.syncHealth],
    ] as const) {
      const box = table(locale);
      const headers = [
        ...box.querySelectorAll('[data-slot="data-table-header-label"]'),
      ].map((label) => label.textContent);
      expect(headers).not.toContain(locale === "en" ? "Error" : "Fehler");
      expect(headers).toContain(t.columns.rows);
      const lines = box.querySelectorAll('[data-slot="data-table-row-detail"]');
      // Only the failed run has one, in its row's first cell.
      expect(lines).toHaveLength(1);
      const cell = lines[0]! as HTMLElement;
      expect(cell.closest("td")?.querySelector("a")?.textContent).toContain(
        RUN.connectionName,
      );
      expect(cell.textContent).toContain(RUN.errorMessage);
      const english = cell.querySelector('[lang="en"]');
      if (locale === "de") expect(english?.textContent).toBe(RUN.errorMessage);
      else expect(english).toBeNull();
      // It describes the row's link.
      const link = box.querySelector<HTMLAnchorElement>(
        '[data-slot="data-table-link"]',
      )!;
      expect(link.getAttribute("aria-describedby")).toBe(cell.id);
    }
  });
});
