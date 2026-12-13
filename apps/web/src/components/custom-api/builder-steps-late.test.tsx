// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { act, useState } from "react";

import {
  CUSTOM_API_LIMITS,
  type CustomApiDraft,
  type CustomApiTestResponse,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { CustomApiRequestError } from "@/lib/custom-api";
import {
  emptyBuilderState,
  pickRecords,
  setFieldType,
  stepIssues,
  toggleField,
  withRequest,
  type BuilderState,
} from "@/lib/custom-api-builder";
import { fieldIssues } from "@/lib/custom-api-field-issues";
import { mountI18n } from "@/lib/i18n/test-render";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { choose, click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { CustomApiBuilder } from "./builder";
import type { BuilderClient } from "./builder-actions";
import { FieldMapping } from "./field-mapping";
import { TestPanel } from "./test-panel";
import { DRAFT, D, TEST_RESPONSE, W } from "./test-fixtures";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: () => {} }),
}));
vi.mock("@/lib/notify/notify-provider", () => ({ useNotify: () => vi.fn() }));

// Plan Task 23, review fix round 1: the Response, Paging and test panel
// findings (marks a type cannot hold, the paging fields' own words, the
// panel's one live region, the 100-field limit, a refusal at a closed
// field's details).

const LOCALES: Locale[] = ["en", "de"];
const labels = (locale: Locale) =>
  (locale === "de" ? customApiDe : customApiEn).customApi;
const NEW = `/workspaces/${W}/custom-apis/new`;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
  window.sessionStorage.clear();
  document.body.innerHTML = "";
});

const mount = async (ui: Parameters<typeof mountI18n>[0], locale?: Locale) => {
  await unmount?.();
  ({ unmount } = await mountI18n(ui, locale));
  await settle();
};

const field = (
  path: string,
  name: string,
  type: "string" | "integer" | "date" | "timestamp" | "decimal",
) => ({ path, id: path, name, type, nullable: false, samples: [] });

/** Records at "data": a date (the time field, chosen) and a text id key. */
function mapped(extra = 0): BuilderState {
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
  state = pickRecords(withRequest(state, { path: "/stats" }), "data");
  state = toggleField(state, field("id", "ID", "string"), true);
  state = toggleField(state, field("day", "Day", "date"), true);
  for (let i = 0; i < extra; i += 1)
    state = toggleField(state, field(`m${i}`, `Metric ${i}`, "decimal"), true);
  return {
    ...state,
    keyChosen: true,
    stream: { ...state.stream, keyFields: ["id"], reportingField: "day" },
  };
}

/** FieldMapping holding its own state, as the builder's step does. */
function Live({ initial }: { initial: BuilderState }) {
  const [state, setState] = useState(initial);
  return (
    <FieldMapping
      state={state}
      update={(change) => setState((current) => change(current))}
      suggestions={[]}
    />
  );
}

const rowOf = (table: HTMLElement, text: string) =>
  allByRole("row", undefined, table).find(
    (row) => row.closest("tbody") && row.textContent?.includes(text),
  )!;

describe("marks a field's type cannot hold (Important 1)", () => {
  it("a time field changed to text stops being the time field", () => {
    const state = setFieldType(mapped(), "day", "string");
    expect(state.stream.reportingField).toBeNull();
    // A JSON key stops being the key: the step asks for one again.
    const json = setFieldType(mapped(), "id", "json");
    expect(json.stream.keyFields).toEqual([]);
    expect(stepIssues(json, "response")).toContain("issues.keyMissing");
    // A type that can hold the mark keeps it.
    expect(
      setFieldType(mapped(), "day", "timestamp").stream.reportingField,
    ).toBe("day");
  });

  it.each(LOCALES)(
    "says so under the field's row and offers Stop using as time on the time field (%s)",
    async (locale) => {
      const c = labels(locale).response;
      await mount(<Live initial={mapped()} />, locale);
      const table = byRole("table", c.mapping.tableLabel);
      await choose(
        byRole("combobox", `day: ${c.columns.type}`),
        c.types.string,
      );
      await settle();
      const row = rowOf(table, "Day");
      const chips = (at: HTMLElement) =>
        [...at.querySelectorAll('[data-slot="status-chip"]')].map(
          (chip) => chip.textContent,
        );
      expect(chips(row)).not.toContain(c.timeMark);
      const notice = c.mapping.lostTime.replace("{type}", c.types.string);
      expect(hasText(notice, row)).toBe(true);
      // Read out once, from a status mounted before.
      expect(
        allByRole("status").some((status) => status.textContent === notice),
      ).toBe(true);
    },
  );

  it("offers Stop using as time on a time field whatever its type", async () => {
    const c = labels("en").response;
    // A saved state where the time field is no date (before this fix).
    const stuck = mapped();
    stuck.stream.fields = stuck.stream.fields.map((f) =>
      f.id === "day" ? { ...f, type: "string" } : f,
    );
    await mount(<Live initial={stuck} />);
    const table = byRole("table", c.mapping.tableLabel);
    const row = rowOf(table, "Day");
    await click(byRole("button", /Actions for Day/, row));
    expect(byRole("menuitem", c.mapping.stopTime)).toBeTruthy();
    await click(byRole("menuitem", c.mapping.stopTime));
    expect(
      [
        ...rowOf(table, "Day").querySelectorAll('[data-slot="status-chip"]'),
      ].map((chip) => chip.textContent),
    ).not.toContain(c.timeMark);
  });
});

describe("paging fields say what is wrong (Important 2)", () => {
  it.each(LOCALES)(
    "a limit of 0 asks for at least the schema's minimum (%s)",
    (locale) => {
      const state = mapped();
      state.stream.pagination = {
        type: "offset",
        offsetParam: "offset",
        limitParam: "limit",
        limit: 0,
      };
      const limit = fieldIssues(state, "paging").find(
        (issue) => issue.field === "custom-api-limit",
      );
      expect(limit).toMatchObject({
        message: "fieldErrors.atLeast",
        filled: true,
        values: { min: 1 },
      });
      const over = { ...state.stream.pagination, limit: 5000 };
      expect(
        fieldIssues(
          { ...state, stream: { ...state.stream, pagination: over } },
          "paging",
        ).find((issue) => issue.field === "custom-api-limit"),
      ).toMatchObject({ message: "fieldErrors.atMost", values: { max: 1000 } });
      // An empty parameter name still asks for a value, once left.
      const empty = {
        ...state.stream.pagination,
        offsetParam: "",
      };
      expect(
        fieldIssues(
          { ...state, stream: { ...state.stream, pagination: empty } },
          "paging",
        ).find((issue) => issue.field === "custom-api-offset-param"),
      ).toMatchObject({ message: "fieldErrors.required", filled: false });
      const words = labels(locale).fieldErrors;
      expect(words.atLeast).toContain("{min}");
    },
  );

  it.each(LOCALES)("shows it at the field in the step (%s)", async (locale) => {
    const c = labels(locale);
    const state = mapped();
    state.stream.pagination = {
      type: "offset",
      offsetParam: "offset",
      limitParam: "limit",
      limit: 0,
    };
    window.history.replaceState(null, "", `${NEW}?step=paging`);
    await mount(
      <CustomApiBuilder
        workspaceId={W}
        canEdit
        projects={[]}
        initial={{ state: { ...state, lastTest: null }, step: "paging" }}
        api={client() as unknown as BuilderClient}
      />,
      locale,
    );
    const limit = document.getElementById("custom-api-limit")!;
    expect(accessibleDescription(limit)).toBe(
      c.fieldErrors.atLeast.replace("{min}", "1"),
    );
    expect(accessibleDescription(limit)).not.toContain(c.fieldErrors.required);
  });
});

describe("the test panel's one live region (Important 3)", () => {
  it("holds how the test went, never the request log or the response", async () => {
    const c = labels("en");
    const passed: CustomApiTestResponse = {
      ...TEST_RESPONSE,
      log: [
        {
          page: 1,
          method: "GET",
          url: "https://api.example.test/stats",
          status: 200,
          durationMs: 5,
          bytes: 100,
          records: 1,
        },
      ],
    };
    // Mounted pending (no answer yet), then the answer arrives.
    let show: (test: CustomApiTestResponse | null) => void = () => {};
    function Panel() {
      const [test, setTest] = useState<CustomApiTestResponse | null>(null);
      show = setTest;
      return <TestPanel test={test} error={null} pending={test === null} />;
    }
    await mount(<Panel />);
    const live = document.querySelector('[data-slot="test-status"]')!;
    expect(live.getAttribute("role")).toBe("status");
    await act(async () => show(passed));
    await settle();
    // The same element, now with the result (so it is announced).
    expect(document.querySelector('[data-slot="test-status"]')).toBe(live);
    expect(live.textContent).toContain(c.test.ok);
    const log = byRole("table", c.log.tableLabel);
    const response = byRole("region", c.test.responseLabel);
    for (const part of [log, response]) {
      expect(live.contains(part)).toBe(false);
      expect(part.closest('[aria-live], [role="status"], [role="alert"]')).toBe(
        null,
      );
    }
  });
});

describe("the 100-field limit (Important 4)", () => {
  it.each(LOCALES)(
    "is Response's issue with the number to remove, before Save (%s)",
    async (locale) => {
      const c = labels(locale);
      const max = CUSTOM_API_LIMITS.fieldsPerStream;
      const state = mapped(max); // id, day and 100 metrics: 2 too many
      expect(state.stream.fields).toHaveLength(max + 2);
      expect(stepIssues(state, "response")).toContain("issues.tooManyFields");
      expect(stepIssues(mapped(max - 2), "response")).not.toContain(
        "issues.tooManyFields",
      );
      window.history.replaceState(null, "", `${NEW}?step=response`);
      await mount(
        <CustomApiBuilder
          workspaceId={W}
          canEdit
          projects={[]}
          initial={{ state, step: "response" }}
          api={client() as unknown as BuilderClient}
        />,
        locale,
      );
      const words = c.issues.tooManyFields
        .replace("{max}", String(max))
        .replace("{remove}", "2");
      // In "Before you continue", linked to the mapping's own region…
      const list = byRole("group", c.nav.before);
      const link = byRole("link", words, list);
      expect(link.getAttribute("href")).toBe("#custom-api-field-mapping");
      expect(
        document.getElementById("custom-api-field-mapping"),
      ).not.toBeNull();
      // …and near the table, with the count.
      expect(
        hasText(words, document.querySelector('[data-slot="field-mapping"]')!),
      ).toBe(true);
      expect(
        hasText(c.response.mapping.limit.replace("{max}", String(max))),
      ).toBe(true);
    },
  );
});

describe("a refusal at a closed field's details (onReveal)", () => {
  it("opens that field's details, also when the search hides its row", async () => {
    const c = labels("en");
    const api = client();
    const state = mapped(20);
    api.updateDraft.mockRejectedValueOnce(
      new CustomApiRequestError(400, "custom_api_definition_invalid", [
        {
          path: "streams.0.fields.7.unit",
          code: "invalid",
          message: "This unit is not allowed.",
        },
      ]),
    );
    window.history.replaceState(null, "", `${NEW}?step=response&draft=${D}`);
    await mount(
      <CustomApiBuilder
        workspaceId={W}
        canEdit
        projects={[]}
        draftId={D}
        initial={{ state, step: "response" }}
        api={api as unknown as BuilderClient}
      />,
    );
    // The row of field 7 ("Metric 5") is hidden by the search.
    await typeInto(byRole("searchbox", c.response.mapping.searchLabel), "Day");
    await settle();
    expect(
      hasText("Metric 5", byRole("table", c.response.mapping.tableLabel)),
    ).toBe(false);
    await click(byRole("button", c.nav.continue));
    await settle(60);
    const unit = document.getElementById("custom-api-field-m5-unit");
    expect(unit).not.toBeNull();
    expect(accessibleDescription(unit!)).toContain("This unit is not allowed.");
    expect(queryByRole("alert")).toBeNull();
  });
});

function client(draft: Partial<CustomApiDraft> = {}) {
  const answer = { ...DRAFT, secretsSet: [], ...draft };
  return {
    createDraft: vi.fn(async () => answer),
    updateDraft: vi.fn(async () => answer),
    deleteDraft: vi.fn(async () => {}),
    testDraft: vi.fn(),
    promoteDraft: vi.fn(),
    createDefinition: vi.fn(),
    saveDefinitionVersion: vi.fn(),
    startCustomOAuth: vi.fn(),
  } satisfies Record<keyof BuilderClient, unknown>;
}
