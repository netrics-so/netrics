// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DataField, PreparationGraph } from "@netrics/domain";
import type { PreparationDraft } from "@/lib/data-api";
import { mountI18n } from "@/lib/i18n/test-render";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";
import { settle } from "@/test/interact";
import { PreparationEditor } from "./preparation-editor";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

const sources = [
  { id: "sales", name: "Sales", fields: [] },
  { id: "regions", name: "Regions", fields: [] },
] as unknown as Parameters<typeof PreparationEditor>[0]["sources"];

const fields: DataField[] = [
  { id: "day", name: "Day", type: "date", nullable: false },
  { id: "amount", name: "Amount", type: "decimal", nullable: true },
  { id: "region", name: "Region", type: "string", nullable: true },
];

/** Five steps: a source and four operations on it. */
const fiveSteps: PreparationGraph = {
  version: 1,
  nodes: [
    { id: "source", type: "source", datasetId: "sales" },
    {
      id: "rename",
      type: "rename",
      input: "source",
      names: { region: "Area" },
    },
    {
      id: "net",
      type: "calculate",
      input: "rename",
      fieldId: "doubled",
      name: "Doubled",
      expression: {
        kind: "call",
        fn: "multiply",
        args: [
          { kind: "field", fieldId: "amount" },
          { kind: "literal", type: "decimal", value: "2" },
        ],
      },
    },
    {
      id: "positive",
      type: "filter",
      input: "net",
      expression: {
        kind: "call",
        fn: "gt",
        args: [
          { kind: "field", fieldId: "amount" },
          { kind: "literal", type: "decimal", value: "0" },
        ],
      },
    },
    {
      id: "unique",
      type: "deduplicate",
      input: "positive",
      keys: ["day"],
      keep: "first",
    },
  ],
  outputs: ["unique"],
};

const draft = (
  overrides: Partial<PreparationDraft> = {},
): PreparationDraft => ({
  id: "00000000-0000-4000-8000-000000000001",
  name: "Sales cleaned",
  graph: fiveSteps,
  projectId: null,
  version: 4,
  publishedVersion: 3,
  hasUnpublishedChanges: true,
  inputsDiffer: false,
  updatedAt: "2026-11-01T00:00:00.000Z",
  ...overrides,
});

const sample = {
  fields: [
    ...fields,
    { id: "doubled", name: "Doubled", type: "decimal", nullable: true },
  ],
  rows: [
    { day: "2026-11-01", amount: "2.50", region: "North", doubled: "5" },
    { day: "2026-11-02", amount: "1.00", region: "South", doubled: "2" },
  ],
  truncated: false,
  rowCount: 2,
  offset: 0,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** The API as the editor sees it: every preview answers `preview`. */
function stubApi(
  preview: (graph: PreparationGraph) => Response | Promise<Response>,
  /** Any other request; undefined: 404. */
  other: (url: string, init?: RequestInit) => Response | undefined = () =>
    undefined,
) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/preparations/preview"))
      return preview(
        (JSON.parse(String(init?.body)) as { graph: PreparationGraph }).graph,
      );
    return other(String(url), init) ?? json(404, { error: "not_found" });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
const answers = (graph: PreparationGraph) =>
  json(200, {
    outputs: Object.fromEntries(graph.outputs.map((id) => [id, sample])),
    warnings: [],
    rejectedRows: 0,
  });

beforeEach(() => {
  // jsdom has no matchMedia: the panes are side by side.
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function open(
  initial: PreparationDraft | null,
  locale: "en" | "de" = "en",
) {
  mounted = await mountI18n(
    <PreparationEditor
      workspaceId="workspace"
      backHref="/workspaces/workspace/data?section=preparations"
      sources={sources}
      initial={initial}
      onSaved={() => {}}
      onClose={() => {}}
      onDirty={() => {}}
    />,
    locale,
  );
  for (let i = 0; i < 5; i++) await settle(10);
}

const steps = () => byRole("list", /steps|Schritte/);
/** Each step's own button (the row's first), in order. */
const stepButtons = () => [
  ...steps().querySelectorAll<HTMLButtonElement>(
    ":scope > li > div > button:first-child",
  ),
];

describe("PreparationEditor", () => {
  it.each([
    ["en", "Undo", "Redo"],
    ["de", "Rückgängig", "Wiederholen"],
  ] as const)(
    "offers disabled undo and redo before any edit (%s)",
    async (locale, undo, redo) => {
      stubApi(answers);
      await open(null, locale);
      expect(byRole("button", undo).hasAttribute("disabled")).toBe(true);
      expect(byRole("button", redo).hasAttribute("disabled")).toBe(true);
    },
  );

  it.each([
    ["en", "The preview appears once a dataset is chosen."],
    ["de", "Die Vorschau erscheint, sobald ein Datensatz gewählt ist."],
  ] as const)(
    "says the preview comes with a dataset before one is chosen (%s)",
    async (locale, text) => {
      stubApi(answers);
      await open(null, locale);
      const preview = byRole("group", locale === "en" ? "Preview" : "Vorschau");
      expect(preview.textContent).toContain(text);
      expect(preview.textContent).not.toMatch(/No rows|Keine Zeilen/);
    },
  );

  it.each([
    ["en", "Update preview automatically"],
    ["de", "Vorschau automatisch aktualisieren"],
  ] as const)(
    "offers a switch for the automatic preview, on by default (%s) (#950)",
    async (locale, label) => {
      stubApi(answers);
      await open(null, locale);
      expect(byRole("switch", label).getAttribute("aria-checked")).toBe("true");
    },
  );

  it("serves its steps disabled until the first check returns (#729)", async () => {
    // A click before hydration, or while the first check starts, would be
    // lost: the steps take one only once it is done.
    let answer: (response: Response) => void = () => {};
    stubApi(() => new Promise<Response>((resolve) => (answer = resolve)));
    await open(draft());
    expect(stepButtons()).toHaveLength(5);
    for (const button of stepButtons())
      expect(button.hasAttribute("disabled")).toBe(true);
    expect(hasText("Preparing preview…")).toBe(true);
    // The selected step's Edit waits too, and says why.
    const edit = byRole("button", "Edit step");
    expect(edit.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(edit)).toBe(
      "Available once the preview is ready.",
    );
    await act(async () => answer(answers(fiveSteps)));
    await settle(30);
    for (const button of stepButtons())
      expect(button.hasAttribute("disabled")).toBe(false);
  });

  it.each([
    ["en", 3, 3, false, "Published v3", null],
    ["en", 4, 3, true, "Unpublished changes", "Published v3"],
    ["de", 4, 3, true, "Unveröffentlichte Änderungen", "Veröffentlicht v3"],
    // Saved, but equal to the release by content (#697).
    ["en", 4, 3, false, "Published v3", null],
    ["en", 2, null, false, "Draft", null],
  ] as const)(
    "marks a saved draft that differs from its release as unpublished (%s, v%i of v%s, %s) (#632, #697)",
    async (locale, version, publishedVersion, changed, chip, line) => {
      stubApi(answers);
      await open(
        draft({
          graph: { version: 1, nodes: [], outputs: [] },
          version,
          publishedVersion,
          hasUnpublishedChanges: changed,
        }),
        locale,
      );
      const header = document.querySelector('[data-slot="page-header"]')!;
      expect(
        header.querySelector('[data-slot="status-chip"]')?.textContent,
      ).toBe(chip);
      if (line) expect(header.textContent).toContain(line);
      expect(byRole("heading", "Sales cleaned").tagName).toBe("H1");
    },
  );

  it("offers Publish as the one primary action, Save beside it", async () => {
    stubApi(answers);
    await open(draft());
    const header = document.querySelector('[data-slot="page-header"]')!;
    const publish = [...header.querySelectorAll("button")].filter(
      (button) => button.textContent === "Publish",
    );
    expect(publish).toHaveLength(1);
    expect(publish[0]!.dataset.variant).toBe("primary");
    const save = [...header.querySelectorAll("button")].find(
      (button) => button.textContent === "Save draft",
    )!;
    expect(save.dataset.variant).toBe("secondary");
  });

  it("after a failed publish, Publish retries it; Save says there is nothing to save, as the model's header does (#1213)", async () => {
    let failures = 1;
    const fetch = stubApi(answers, (url) =>
      url.includes("/impact")
        ? json(200, {
            target: { kind: "preparation", id: draft().id },
            preparations: [],
            models: [],
            measures: [],
            dashboards: [],
            screens: [],
            hidden: { preparations: 0, models: 0, dashboards: 0, screens: 0 },
            changedMeasureIds: null,
          })
        : url.endsWith("/publish")
          ? failures-- > 0
            ? json(503, { error: "unavailable" })
            : json(200, {
                preparation: draft({ publishedVersion: 4 }),
              })
          : undefined,
    );
    await open(draft());
    const header = () => document.querySelector('[data-slot="page-header"]')!;
    const button = (text: string) =>
      [...header().querySelectorAll("button")].find(
        (item) => item.textContent === text,
      )!;
    const publishes = () =>
      fetch.mock.calls.filter(([url]) => String(url).endsWith("/publish"))
        .length;
    const confirm = async () => {
      await act(async () => button("Publish").click());
      await settle(30);
      const dialog = byRole("dialog");
      await act(async () =>
        [...dialog.querySelectorAll("button")]
          .find((item) => item.textContent === "Publish")!
          .click(),
      );
      await settle(30);
    };
    await confirm();
    expect(publishes()).toBe(1);
    expect(allByRole("alert")).toHaveLength(1);
    const unavailable = (control: HTMLElement) =>
      control.hasAttribute("disabled") ||
      control.getAttribute("aria-disabled") === "true";
    expect(unavailable(button("Publish"))).toBe(false);
    expect(unavailable(button("Save draft"))).toBe(true);
    expect(accessibleDescription(button("Save draft"))).toBe(
      "No unsaved changes.",
    );
    await confirm();
    expect(publishes()).toBe(2);
    expect(queryByRole("alert")).toBeNull();
  });

  it.each([
    [
      "en",
      "Save draft",
      "Publish",
      "Available once the input versions are loaded.",
    ],
    [
      "de",
      "Entwurf speichern",
      "Veröffentlichen",
      "Verfügbar, sobald die Eingabeversionen geladen sind.",
    ],
  ] as const)(
    "while the input versions failed to load, Save and Publish say why, as the model's do (%s) (#1213)",
    async (locale, save, publish, reason) => {
      stubApi(answers, (url) =>
        url.includes("/inputs") ? json(500, { error: "internal" }) : undefined,
      );
      await open(draft({ restoredFromVersion: 2 }), locale);
      const header = document.querySelector('[data-slot="page-header"]')!;
      for (const text of [save, publish]) {
        const control = [...header.querySelectorAll("button")].find(
          (item) => item.textContent === text,
        )!;
        expect(accessibleDescription(control)).toBe(reason);
      }
    },
  );

  it("a step with an error shows it at the step and in one banner, not twice in the preview", async () => {
    stubApi(() =>
      json(422, {
        error: "data_field_missing",
        nodeId: "net",
        fieldId: "amount",
      }),
    );
    await open(draft());
    const failed = steps().querySelector('li[data-state="failed"]')!;
    expect(failed).not.toBeNull();
    expect(failed.textContent).toContain("Failed");
    expect(failed.textContent).toContain("This step failed.");
    const alerts = allByRole("alert").filter((alert) =>
      alert.textContent?.includes("This step failed."),
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.closest('[data-slot="banner"]')).not.toBeNull();
    // The preview pane does not repeat it.
    const preview = byRole("group", "Preview");
    expect(preview.textContent).not.toContain("This step failed.");
  });

  it("sends one save for two clicks before the busy state renders", async () => {
    const fetch = stubApi(answers);
    await open(draft());
    await act(async () => {
      const name = byRole("textbox", "Preparation name") as HTMLInputElement;
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      set.call(name, "Sales cleaned again");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle(20);
    const header = document.querySelector('[data-slot="page-header"]')!;
    const save = [...header.querySelectorAll("button")].find(
      (button) => button.textContent === "Save draft",
    )!;
    const saves = () =>
      fetch.mock.calls.filter(
        ([url, init]) =>
          !String(url).endsWith("/preview") &&
          (init as RequestInit | undefined)?.method !== undefined &&
          (init as RequestInit).method !== "GET",
      ).length;
    // Both clicks land in the same task, before React renders it busy.
    await act(async () => {
      save.click();
      save.click();
    });
    await settle(30);
    expect(saves()).toBe(1);
  });

  it("a save that meets someone else's keeps the draft and offers the choice; Save mine anyway names their version (#1207)", async () => {
    let refused = 1;
    const sent: { method: string; body: unknown }[] = [];
    stubApi(answers, (url, init) => {
      const method = init?.method ?? "GET";
      if (!/\/preparations\/[^/]+$/.test(url)) return undefined;
      if (method === "GET")
        return json(200, {
          preparation: draft({ version: 7, name: "Theirs" }),
        });
      const body = JSON.parse(String(init?.body)) as { name: string };
      sent.push({ method, body });
      return refused-- > 0
        ? json(409, { error: "version_conflict" })
        : json(200, { preparation: draft({ version: 8, name: body.name }) });
    });
    await open(draft());
    await act(async () => {
      const name = byRole("textbox", "Preparation name") as HTMLInputElement;
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      set.call(name, "Mine");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle(20);
    const header = document.querySelector('[data-slot="page-header"]')!;
    const save = [...header.querySelectorAll("button")].find(
      (button) => button.textContent === "Save draft",
    )!;
    await act(async () => save.click());
    await settle(30);
    const banner = byRole("alert", /Someone else saved this meanwhile/);
    expect(
      (byRole("textbox", "Preparation name") as HTMLInputElement).value,
    ).toBe("Mine");
    await act(async () => byRole("button", "Save mine anyway", banner).click());
    await settle(30);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.body).toMatchObject({ name: "Mine", version: 7 });
    expect(queryByRole("alert", /Someone else saved/)).toBeNull();
  });

  it("opens History from `&history=1` once and takes it out of the URL", async () => {
    stubApi(answers);
    window.history.replaceState(
      null,
      "",
      "/workspaces/workspace/data?preparation=p&history=1",
    );
    await open(draft());
    expect(byRole("dialog", "Version history")).toBeTruthy();
    expect(window.location.search).toBe("?preparation=p");
    window.history.replaceState(null, "", "/");
  });

  it("moving a step by its menu with the keyboard keeps focus on the moved step", async () => {
    const fetch = stubApi(answers);
    await open(draft());
    const filter = () =>
      stepButtons().find((button) =>
        button.textContent?.includes("Filter rows"),
      )!;
    expect(stepButtons().indexOf(filter())).toBe(3);
    const menu = byRole("button", "Actions for Filter rows");
    menu.focus();
    await act(async () => {
      menu.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await settle(30);
    // Opened by the key alone.
    expect(queryByRole("menuitem", "Move step earlier")).not.toBeNull();
    const earlier = byRole("menuitem", "Move step earlier");
    const calls = fetch.mock.calls.length;
    await act(async () => {
      earlier.focus();
      earlier.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    for (let i = 0; i < 8; i++) await settle(20);
    // It checked the moved graph, and the step is the third now.
    expect(fetch.mock.calls.length).toBeGreaterThan(calls);
    expect(stepButtons().indexOf(filter())).toBe(2);
    expect(document.activeElement).toBe(filter());
    expect(filter().getAttribute("aria-current")).toBe("step");
  });
});

describe("PreparationEditor: a cast step's rejected rows (#1182)", () => {
  /** A source and a cast step that reads the amount as a number. */
  const castGraph: PreparationGraph = {
    version: 1,
    nodes: [
      { id: "source", type: "source", datasetId: "sales" },
      {
        id: "amount-number",
        type: "cast",
        input: "source",
        fieldId: "amount",
        to: "decimal",
        onError: "null",
        read: { decimalSeparator: ",", dateOrder: "dmy" },
      },
    ],
    outputs: ["amount-number"],
  };
  const long = "x".repeat(119) + "…";
  /**
   * Every preview answers the cast step with its own count and examples;
   * the whole graph's `rejectedRows` is another number on purpose, so the
   * step shows its own.
   */
  const castAnswers =
    (rejectedRows: number, rejectedExamples: string[], total = 7) =>
    (graph: PreparationGraph) =>
      json(200, {
        outputs: Object.fromEntries(
          graph.outputs.map((id) => [
            id,
            graph.nodes.find((node) => node.id === id)?.type === "cast"
              ? { ...sample, rejectedRows, rejectedExamples }
              : sample,
          ]),
        ),
        warnings: [],
        rejectedRows: total,
      });
  const preview = () => byRole("group", /^(Preview|Vorschau)$/);

  it.each([
    [
      "en",
      3,
      "3 rows could not be read",
      "Examples of texts that could not be read",
    ],
    [
      "de",
      3,
      "3 Zeilen konnten nicht gelesen werden",
      "Beispiele für Texte, die nicht gelesen werden konnten",
    ],
    [
      "en",
      1,
      "1 row could not be read",
      "Examples of texts that could not be read",
    ],
    [
      "de",
      1,
      "1 Zeile konnte nicht gelesen werden",
      "Beispiele für Texte, die nicht gelesen werden konnten",
    ],
  ] as const)(
    "the cast step that rejected rows shows the count and the examples (%s, %i)",
    async (locale, count, line, examplesLabel) => {
      const examples = ["12,5 €", "<b>n/a</b>", long].slice(0, count);
      stubApi(castAnswers(count, examples));
      await open(draft({ graph: castGraph }), locale);
      const pane = preview();
      expect(pane.textContent).toContain(line);
      // Not the whole graph's count.
      expect(pane.textContent).not.toMatch(/\b7\b/);
      // The examples are behind a disclosure, as plain text.
      const disclosure = byRole("group", line);
      expect(byRole("button", line).tagName).toBe("SUMMARY");
      const list = byRole("list", examplesLabel);
      expect(disclosure.contains(list)).toBe(true);
      expect(
        [...list.querySelectorAll("li")].map((item) => item.textContent),
      ).toEqual(examples);
      expect(list.querySelector("b")).toBeNull();
    },
  );

  /** The whole graph rejected rows; the step's own fields are left out. */
  const graphOnly = (graph: PreparationGraph) =>
    json(200, {
      outputs: Object.fromEntries(graph.outputs.map((id) => [id, sample])),
      warnings: [],
      rejectedRows: 5,
    });
  it.each([
    ["a cast step that rejected none", castGraph, castAnswers(0, [], 5)],
    [
      "a cast step from a server without the step's count",
      castGraph,
      graphOnly,
    ],
    [
      // The fields on a step that is no cast step (which a server never
      // sends): only a cast step shows them.
      "a step that is no cast step",
      fiveSteps,
      (graph: PreparationGraph) =>
        json(200, {
          outputs: Object.fromEntries(
            graph.outputs.map((id) => [
              id,
              { ...sample, rejectedRows: 3, rejectedExamples: ["n/a"] },
            ]),
          ),
          warnings: [],
          rejectedRows: 3,
        }),
    ],
  ] as const)("%s shows nothing", async (_, graph, answer) => {
    stubApi(answer);
    await open(draft({ graph }));
    const pane = preview();
    // The sample is shown: the preview answered.
    expect(pane.textContent).toContain("North");
    expect(pane.textContent).not.toContain("could not be read");
    expect(pane.querySelector("details")).toBeNull();
  });

  it("a cast step whose own sample is not shown yet does not show another step's count", async () => {
    // Two cast steps; the second is shown first, with its own count. The
    // first one's removal is asked for: it is selected at once, while its
    // own sample is still on its way and the second step's is on screen.
    const twoCasts: PreparationGraph = {
      ...castGraph,
      nodes: [
        ...castGraph.nodes,
        {
          id: "region-number",
          type: "cast",
          input: "amount-number",
          fieldId: "region",
          to: "integer",
          onError: "null",
        },
      ],
      outputs: ["region-number"],
    };
    const answer = castAnswers(3, ["North", "South", "East"]);
    stubApi((graph) =>
      graph.outputs[0] === "amount-number"
        ? new Promise<Response>(() => {})
        : answer(graph),
    );
    await open(draft({ graph: twoCasts }));
    const line = "3 rows could not be read";
    expect(preview().textContent).toContain(line);
    const menu = allByRole("button", "Actions for Change column type")[0]!;
    menu.focus();
    await act(async () => {
      menu.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await settle(30);
    const remove = byRole("menuitem", "Remove step");
    await act(async () => {
      remove.focus();
      remove.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    for (let i = 0; i < 8; i++) await settle(20);
    // The first step is selected; the sample is still the second's.
    expect(stepButtons()[1]!.getAttribute("aria-current")).toBe("step");
    expect(preview().textContent).toContain("North");
    expect(preview().textContent).not.toContain(line);
  });
});
