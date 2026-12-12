// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  CustomApiDefinitionResponse,
  CustomApiVersionHistory,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { click, settle } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
} from "@/test/roles";

import { D, W } from "./test-fixtures";
import {
  restoreFlow,
  VersionHistory,
  type HistoryClient,
} from "./version-history";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh, replace: () => {} }),
}));

// A custom API's History tab (#808, plan Task 20).

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const HISTORY: CustomApiVersionHistory = {
  versions: [
    {
      id: id(3),
      version: 3,
      createdAt: "2026-11-20T10:00:00.000Z",
      author: { id: id(9), name: "Ada" },
      current: true,
      sameAs: 1,
      summary: { streams: 1, fields: 4, environments: 1 },
    },
    {
      id: id(2),
      version: 2,
      createdAt: "2026-11-19T09:00:00.000Z",
      author: null,
      current: false,
      sameAs: null,
      summary: { streams: 1, fields: 5, environments: 1 },
    },
  ],
  nextBefore: null,
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  refresh.mockClear();
});

async function mount(
  props: {
    restoreReason?: string | null;
    client?: Partial<HistoryClient>;
  } = {},
  locale: Locale = "en",
) {
  ({ unmount } = await mountI18n(
    <VersionHistory
      workspaceId={W}
      definitionId={D}
      currentVersion={3}
      restoreReason={props.restoreReason ?? null}
      initial={HISTORY}
      client={
        {
          listVersions: vi.fn(),
          getVersion: vi.fn(),
          restoreVersion: vi.fn(),
          ...props.client,
        } as HistoryClient
      }
    />,
    locale,
  ));
}

const en = customApiEn.customApi.history;

async function menuOf(version: number) {
  await click(byRole("button", `Actions for version ${version}`));
  for (let i = 0; i < 20 && !document.querySelector('[role="menu"]'); i++)
    await settle();
  return allByRole("menuitem");
}

describe("VersionHistory", () => {
  it("lists versions newest first: when, by whom, what they hold; the current one marked", async () => {
    await mount();
    const table = byRole("table", en.tableLabel);
    const rows = allByRole("row", undefined, table).slice(1);
    expect(rows.map((row) => hasText("Version 3", row))).toEqual([true, false]);
    expect(hasText(en.current, rows[0]!)).toBe(true);
    expect(hasText(en.current, rows[1]!)).toBe(false);
    expect(hasText("Ada", rows[0]!)).toBe(true);
    expect(hasText("Nov 20, 2026", rows[0]!)).toBe(true);
    expect(hasText(en.unknownAuthor, rows[1]!)).toBe(true);
    expect(hasText("Same as version 1", rows[0]!)).toBe(true);
    expect(hasText("1 data set, 5 fields", rows[1]!)).toBe(true);
  });

  it("the current version cannot be restored onto itself; an older one asks, naming it, then restores", async () => {
    const restoreVersion = vi.fn(
      async () =>
        ({ definition: { currentVersion: 4 } }) as CustomApiDefinitionResponse,
    );
    await mount({ client: { restoreVersion } });
    let items = await menuOf(3);
    const current = items.find((item) => item.textContent === en.restore)!;
    expect(current.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(current)).toContain(en.currentReason);
    await click(current);
    expect(restoreVersion).not.toHaveBeenCalled();
    await act(() =>
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
    );
    items = await menuOf(2);
    await click(items.find((item) => item.textContent === en.restore)!);
    const dialog = byRole("dialog", "Restore version 2?");
    expect(dialog.textContent).toContain("This adds a new version.");
    await click(byRole("button", "Restore version 2", dialog));
    expect(restoreVersion).toHaveBeenCalledWith(W, D, 2, 3);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("a member who may not change it sees why", async () => {
    await mount({ restoreReason: "Your role cannot change custom APIs." });
    const items = await menuOf(2);
    const restore = items.find((item) => item.textContent === en.restore)!;
    expect(restore.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(restore)).toContain(
      "Your role cannot change custom APIs.",
    );
  });

  it("View opens the version read only in a flyout", async () => {
    const getVersion = vi.fn(async () => ({
      version: 2,
      document: {
        schemaVersion: 3,
        name: "Shop API",
        environments: [
          { id: "p", name: "Production", baseUrl: "https://api.example.test" },
        ],
        variables: [],
        auth: { type: "none" },
        defaults: { refreshMinutes: 60, timeZone: "UTC" },
        streams: [],
      },
    }));
    await mount({ client: { getVersion } as never });
    const items = await menuOf(2);
    await click(items.find((item) => item.textContent === en.view)!);
    for (let i = 0; i < 20 && !document.querySelector('[role="dialog"]'); i++)
      await settle();
    const flyout = byRole("dialog", "Version 2");
    expect(hasText("https://api.example.test", flyout)).toBe(true);
    expect(allByRole("textbox", undefined, flyout)).toHaveLength(0);
  });

  it("speaks German", async () => {
    await mount({}, "de");
    const de = customApiDe.customApi.history;
    expect(byRole("table", de.tableLabel)).not.toBeNull();
    expect(hasText(de.unknownAuthor)).toBe(true);
    expect(hasText("Gleich wie Version 1")).toBe(true);
  });
});

describe("restoreFlow", () => {
  it("asks first; declined, nothing is restored", async () => {
    const restoreVersion = vi.fn(
      async () =>
        ({ definition: { currentVersion: 4 } }) as CustomApiDefinitionResponse,
    );
    const question = { title: "t", text: "q", confirm: "c", cancel: "x" };
    const input = {
      workspaceId: W,
      definitionId: D,
      version: 2,
      baseVersion: 3,
      question,
    };
    const ask = vi.fn(async () => true);
    await expect(restoreFlow({ restoreVersion }, ask, input)).resolves.toEqual({
      restored: true,
      currentVersion: 4,
    });
    expect(ask).toHaveBeenCalledWith(question);
    expect(restoreVersion).toHaveBeenCalledWith(W, D, 2, 3);
    restoreVersion.mockClear();
    await expect(
      restoreFlow({ restoreVersion }, async () => false, input),
    ).resolves.toEqual({ restored: false });
    expect(restoreVersion).not.toHaveBeenCalled();
  });
});

async function act(run: () => void) {
  const { act: reactAct } = await import("react");
  await reactAct(async () => run());
  await settle();
}
