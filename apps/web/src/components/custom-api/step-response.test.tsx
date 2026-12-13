// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { act } from "react";

import type { CustomApiTestResponse } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { CustomApiBuilder } from "./builder";
import type { BuilderClient } from "./builder-actions";
import { StepResponse } from "./step-response";
import { TestPanel } from "./test-panel";
import { TEST_RESPONSE, W } from "./test-fixtures";
import {
  emptyBuilderState,
  pickRecords,
  setFieldType,
  stepIssues,
  toggleField,
  updateField,
  withRequest,
  type BuilderState,
} from "@/lib/custom-api-builder";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { optionsOf, typeInto } from "@/test/interact";
import { allByRole, byRole, hasText } from "@/test/roles";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

// Request, Response, the field mapping and the test panel (#807).

const LOCALES: Locale[] = ["en", "de"];

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
});

const STATS: CustomApiTestResponse = {
  ...TEST_RESPONSE,
  response: {
    status: 200,
    contentType: "application/json",
    body: {
      data: [
        {
          date: "2026-11-01",
          orders: 1,
          revenue: { amount: "12.50", currency: "EUR" },
        },
        {
          date: "2026-11-02",
          orders: 2,
          revenue: { amount: "12.50", currency: "EUR" },
        },
        {
          date: "2026-11-03",
          orders: 3,
          revenue: { amount: "12.50", currency: "EUR" },
        },
      ],
      meta: { next: "p2" },
    },
    truncated: false,
    bytes: 300,
  },
  recordArrays: [{ path: "data", length: 3 }],
  records: { path: "data", count: 3, found: true },
  suggestions: [
    {
      path: "date",
      id: "date",
      name: "Date",
      type: "date",
      nullable: false,
      samples: ["2026-11-01"],
    },
    {
      path: "orders",
      id: "orders",
      name: "Orders",
      type: "integer",
      nullable: false,
      samples: ["1"],
    },
    {
      path: "revenue.amount",
      id: "revenue_amount",
      name: "Revenue amount",
      type: "decimal",
      nullable: false,
      samples: ["12.50"],
    },
    {
      path: "revenue.currency",
      id: "revenue_currency",
      name: "Revenue currency",
      type: "string",
      nullable: false,
      samples: ["EUR"],
    },
  ],
  rows: [
    { date: "2026-11-01", orders: 1, revenue_amount: "12.50" },
    { date: "2026-11-02", orders: 2, revenue_amount: "12.50" },
    { date: "2026-11-03", orders: 3, revenue_amount: "12.50" },
  ],
};

function mapped(test: CustomApiTestResponse = STATS): BuilderState {
  let state: BuilderState = {
    ...emptyBuilderState("en", "UTC"),
    name: "Shop API",
    environments: [
      {
        id: "production",
        name: "Production",
        baseUrl: "https://api.example.test",
      },
    ],
  };
  state = pickRecords(withRequest(state, { path: "/builder/stats" }), "data");
  for (const path of ["date", "orders", "revenue.amount"])
    state = toggleField(
      state,
      test.suggestions.find((s) => s.path === path)!,
      true,
    );
  return { ...state, lastTest: test };
}

const element = (state: BuilderState) => (
  <StepResponse
    state={state}
    update={() => {}}
    pending={false}
    previewStale={false}
    onPickRecords={() => {}}
    onRefresh={() => {}}
  />
);

const mount = async (locale: Locale, state: BuilderState) => {
  await mounted?.unmount();
  mounted = await mountI18n(element(state), locale);
};

const render = (locale: Locale, state: BuilderState) =>
  renderI18n(
    <StepResponse
      state={state}
      update={() => {}}
      pending={false}
      previewStale={false}
      onPickRecords={() => {}}
      onRefresh={() => {}}
    />,
    locale,
  );

describe("custom API builder: Response", () => {
  it.each(LOCALES)(
    "shows the suggested types and lets me change them (%s)",
    async (locale) => {
      await mount(locale, mapped());
      const expected =
        locale === "en"
          ? [
              "Suggested: Date",
              "Suggested: Whole number",
              "Suggested: Decimal (money)",
            ]
          : [
              "Vorschlag: Datum",
              "Vorschlag: Ganze Zahl",
              "Vorschlag: Dezimalzahl (Geld)",
            ];
      for (const text of expected) expect(hasText(text)).toBe(true);
      // Every type is offered, the image URL too; the amount is a decimal.
      const amount = byRole(
        "combobox",
        `revenue.amount: ${locale === "en" ? "Type" : "Typ"}`,
      );
      expect(amount.textContent).toContain(
        locale === "en" ? "Decimal (money)" : "Dezimalzahl (Geld)",
      );
      expect(await optionsOf(amount)).toContain(
        locale === "en" ? "Image URL" : "Bild-URL",
      );
      const changed = setFieldType(mapped(), "orders", "number");
      expect(changed.stream.fields.find((f) => f.id === "orders")?.type).toBe(
        "number",
      );
      // The first record's leaves can be ticked; the ticked ones are.
      expect(
        byRole("checkbox", "revenue.amount").getAttribute("aria-checked"),
      ).toBe("true");
      expect(
        byRole("checkbox", "revenue.currency").getAttribute("aria-checked"),
      ).toBe("false");
    },
  );

  it.each(LOCALES)("previews mapped rows in a table (%s)", (locale) => {
    const html = render(locale, mapped());
    expect(html).toContain(
      locale === "en" ? "Preview (3 rows)" : "Vorschau (3 Zeilen)",
    );
    // The Data area's preview table (PreviewTable on DataTable).
    expect(html).toMatch(
      locale === "en"
        ? /<caption[^>]*>Preview rows<\/caption>/
        : /<caption[^>]*>Vorschauzeilen<\/caption>/,
    );
    expect(html.match(/<tr role="row"/g)?.length).toBeGreaterThanOrEqual(4);
    expect(html).toMatch(/<td[^>]*>(<[^>]+>)*2026-11-03</);
  });

  it.each(LOCALES)(
    "says when the request returned no records (%s)",
    (locale) => {
      const empty: CustomApiTestResponse = {
        ...STATS,
        response: { ...STATS.response!, body: { data: [] } },
        records: { path: "data", count: 0, found: true },
        suggestions: [],
        rows: [],
      };
      const html = render(locale, { ...mapped(), lastTest: empty });
      expect(html).toContain(
        locale === "en"
          ? "The request returned no records. Change the request or the time window and send it again."
          : "Die Anfrage hat keine Einträge geliefert.",
      );
    },
  );

  it.each(LOCALES)(
    "shows the request log with redacted URLs as sent by the server (%s)",
    (locale) => {
      const html = renderI18n(
        <TestPanel
          test={{
            ...STATS,
            log: [
              {
                page: 1,
                method: "GET",
                url: "https://api.example.test/builder/stats?key=[redacted]&from=2026-11-01",
                status: 200,
                durationMs: 18,
                bytes: 2048,
                records: 3,
              },
            ],
          }}
          error={null}
          pending={false}
        />,
        locale,
      );
      // The URL as the server redacted it, whole (cut in its cell, with
      // the whole text as its title).
      expect(html).toContain(
        ">https://api.example.test/builder/stats?key=[redacted]&amp;from=2026-11-01<",
      );
      expect(html).toContain(locale === "en" ? "Requests" : "Anfragen");
      expect(html).toContain("18 ms");
      expect(html).toContain("2 KB");
      expect(html).toContain(
        locale === "en"
          ? "The request worked."
          : "Die Anfrage hat funktioniert.",
      );
      // A failed test says why, in the viewer's language.
      const failed = renderI18n(
        <TestPanel
          test={{
            ...STATS,
            ok: false,
            error: { code: "custom_api_auth_rejected", message: "401" },
          }}
          error={null}
          pending={false}
        />,
        locale,
      );
      expect(failed).toContain(
        locale === "en"
          ? "The API refused the login. Check the key or token."
          : "Die API hat die Anmeldung abgelehnt.",
      );
    },
  );

  it.each(LOCALES)("refuses an Authorization header row (%s)", (locale) => {
    const state = withRequest(mapped(), {
      headers: [{ key: "Authorization", value: "Bearer x" }],
    });
    expect(stepIssues(state, "request")).toEqual(["issues.authHeader"]);
    const html = renderI18n(
      <CustomApiBuilder
        workspaceId={W}
        canEdit
        projects={[]}
        initial={{ state, step: "request" }}
        api={{} as BuilderClient}
      />,
      locale,
    );
    expect(html).toContain(
      locale === "en"
        ? "Don&#x27;t add an Authorization header."
        : "Füge keinen Authorization-Header hinzu.",
    );
    // Continue is disabled (the footer's primary Button, plan Task 21).
    expect(html).toMatch(
      /<button(?=[^>]*data-variant="primary")(?=[^>]*aria-disabled="true")[^>]*><span[^>]*>(Continue|Weiter)</,
    );
  });
  it.each(LOCALES)(
    "a response of 500 fields maps and scrolls inside the table frame (%s)",
    async (locale) => {
      const c = (locale === "de" ? customApiDe : customApiEn).customApi
        .response;
      let state = mapped();
      for (let i = 0; i < 500; i += 1)
        state = toggleField(
          state,
          {
            path: `metrics.m${i}`,
            id: `m${i}`,
            name: `Metric ${i}`,
            type: "number",
            nullable: true,
            samples: [],
          },
          true,
        );
      expect(state.stream.fields).toHaveLength(503);
      await mount(locale, state);
      // Every field is a row of the table, which scrolls in a region of
      // its own height (named like the table): never the step.
      const table = byRole("table", c.mapping.tableLabel);
      const rows = () =>
        allByRole("row", undefined, table).filter((row) =>
          row.closest("tbody"),
        );
      expect(rows()).toHaveLength(503);
      const region = byRole("region", c.mapping.tableLabel);
      expect(region.contains(table)).toBe(true);
      expect(region.dataset.slot).toBe("field-mapping-scroll");
      // A tab stop, so the arrow keys scroll it.
      expect(region.tabIndex).toBe(0);
      // A search above it finds fields by name or source path.
      const search = byRole("searchbox", c.mapping.searchLabel);
      await typeInto(search, "m49");
      expect(rows().map((row) => row.textContent)).toEqual(
        expect.arrayContaining([expect.stringContaining("Metric 49")]),
      );
      expect(rows().length).toBeLessThan(20);
      expect(
        hasText(`${rows().length} ${locale === "de" ? "von" : "of"} 503`),
      ).toBe(true);
    },
  );

  it.each(LOCALES)(
    "a field name of 200 characters is cut with a title (%s)",
    async (locale) => {
      const c = (locale === "de" ? customApiDe : customApiEn).customApi
        .response;
      const long = `Revenue ${"x".repeat(192)}`;
      expect(long).toHaveLength(200);
      const state = updateField(mapped(), "orders", { name: long });
      await mount(locale, state);
      const table = byRole("table", c.mapping.tableLabel);
      // The name's cell holds the whole text for the title while cut
      // (DataTable's truncate column: one line, title when cut).
      const cell = allByRole("cell", undefined, table).find((td) =>
        td.textContent?.includes(long),
      );
      expect(cell).toBeTruthy();
      const cut = cell!.querySelector('[data-slot="truncate"]') as HTMLElement;
      expect(cut).not.toBeNull();
      expect(cut.textContent).toBe(long);
      // Measured as cut (as on pointer entry), it carries the whole name.
      Object.defineProperty(cut, "scrollWidth", { value: 900 });
      Object.defineProperty(cut, "clientWidth", { value: 200 });
      await act(async () => {
        cut.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
      });
      expect(cut.getAttribute("title")).toBe(long);
    },
  );
});
