// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { commonDe } from "@/messages/common/de";
import { commonEn } from "@/messages/common/en";
import { studioDe } from "@/messages/studio/de";
import { studioEn } from "@/messages/studio/en";

import {
  StudioProvider,
  type StudioContextValue,
} from "../context/studio-context";
import {
  captureSaves,
  openOn,
  studioBar,
  tabPanel,
} from "../inspector/fields/family-test-harness";
import {
  ID,
  byRole,
  testLoad,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  type,
} from "../inspector/test-studio";
import { unfinishedTexts, type UnfinishedTexts } from "./unfinished-texts";
import { useHeld } from "./use-held";

/*
 * The Studio's one way to hold an unfinished text (`useHeld`): a text
 * the field does not take is held in the registry and released once it
 * parses; a dormant entry's text comes back with its field on Undo; Save
 * refuses while one is held; a held empty value says what to enter.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const taken: number[] = [];

/** A whole number field over `useHeld`: digits are taken, else held. */
function Count({ value }: { value: number }) {
  const count = useHeld({
    key: "field:w:count",
    value,
    at: {
      widgetId: "w",
      slideId: null,
      tab: "style",
      fieldId: "count",
      label: "Count",
    },
    parse: (text) =>
      /^\d+$/.test(text)
        ? { ok: true, value: Number(text) }
        : { ok: false, issue: null },
  });
  return (
    <input
      aria-label="Count"
      data-held={count.held || undefined}
      value={count.text}
      onChange={(event) => {
        const text = event.target.value;
        count.onTextChange(text);
        if (/^\d+$/.test(text)) taken.push(Number(text));
      }}
    />
  );
}

function inStudio(registry: UnfinishedTexts, value: number) {
  return (
    <StudioProvider
      value={{ unfinished: registry } as unknown as StudioContextValue}
    >
      <Count value={value} />
    </StudioProvider>
  );
}

const text = (value: string) =>
  ({
    type: "text",
    id: ID(11),
    x: 0,
    y: 0,
    w: 4,
    h: 2,
    title: null,
    text: value,
    options: { size: "body", align: "start" },
  }) as unknown as DashboardWidget;

const unfinished = (label: string) =>
  studioEn.studio.session.unfinished.replace("{label}", label);

describe("useHeld", () => {
  it("holds an unfinished text and releases it when it parses", async () => {
    taken.length = 0;
    const registry = unfinishedTexts();
    const mounted = await mountI18n(inStudio(registry, 3));
    unmount = mounted.unmount;
    const field = () => document.querySelector<HTMLInputElement>("input")!;
    expect(field().value).toBe("3");
    await type(field(), "1,");
    expect(registry.items).toEqual([
      expect.objectContaining({ key: "field:w:count", text: "1," }),
    ]);
    expect(field().value).toBe("1,");
    expect(field().dataset.held).toBe("true");
    await type(field(), "12");
    expect(registry.items).toEqual([]);
    expect(taken).toEqual([12]);
    expect(field().dataset.held).toBeUndefined();
  });

  it("Undo restoring a dormant entry brings back its text", async () => {
    unmount = await openOn(text("Short"), "Content");
    const long = "x".repeat(501);
    await type(byRole("textbox", "Text", tabPanel()), long);
    // Another type: the text's field is gone, its entry dormant.
    await click(byRole("combobox", "Type", inspector()));
    await click(byRole("option", /^Clock/));
    await settle();
    expect(tabPanel().querySelector("textarea")).toBeNull();
    await click(byRole("button", studioEn.studio.editor.undo, studioBar()));
    await settle(20);
    await click(byRole("tab", /^Content/, inspector()));
    const field = byRole("textbox", "Text", tabPanel()) as HTMLTextAreaElement;
    expect(field.value).toBe(long);
    expect(field.getAttribute("aria-invalid")).toBe("true");
  });

  it("Save is refused while a text is held", async () => {
    unmount = await openOn(text("Short"), "Content");
    const field = byRole("textbox", "Text", tabPanel());
    await type(field, "x".repeat(501));
    const sent = captureSaves();
    await click(byRole("button", commonEn.common.save, studioBar()));
    await settle();
    expect(sent).toHaveLength(0);
    expect(byRole("link", unfinished("Text"))).toBeTruthy();
    // Released: Save sends.
    await type(field, "Long enough");
    await click(byRole("button", commonEn.common.save, studioBar()));
    await settle();
    expect(sent).toHaveLength(1);
  });

  it("an emptied Name says Enter a name.", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    await type(byRole("textbox", studioEn.studio.dashboardTab.name), "");
    await click(byRole("button", commonEn.common.save, studioBar()));
    await settle();
    expect(byRole("link", "Enter a name.")).toBeTruthy();
    expect(document.body.textContent).not.toContain(
      unfinished(studioEn.studio.dashboardTab.name),
    );
  });

  it("in German, an emptied Name and Default duration say what to enter", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }]),
      testLoad(),
      "de",
    ));
    await openDashboardTab(studioDe.studio.inspector.dashboard);
    await type(byRole("textbox", studioDe.studio.dashboardTab.name), "");
    await type(byRole("spinbutton", studioDe.studio.dashboardTab.duration), "");
    await click(byRole("button", commonDe.common.save, studioBar()));
    await settle();
    expect(byRole("link", "Gib einen Namen ein.")).toBeTruthy();
    expect(byRole("link", "Gib eine Standarddauer ein.")).toBeTruthy();
  });

  it("an emptied Default duration says Enter a default duration.", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    await type(byRole("spinbutton", studioEn.studio.dashboardTab.duration), "");
    await click(byRole("button", commonEn.common.save, studioBar()));
    await settle();
    expect(byRole("link", "Enter a default duration.")).toBeTruthy();
    // A text that is no number keeps the general words.
    await type(
      byRole("spinbutton", studioEn.studio.dashboardTab.duration),
      "1,",
    );
    await click(byRole("button", commonEn.common.save, studioBar()));
    await settle();
    expect(
      byRole("link", unfinished(studioEn.studio.dashboardTab.duration)),
    ).toBeTruthy();
  });
});

async function openDashboardTab(
  name: string = studioEn.studio.inspector.dashboard,
) {
  await click(byRole("tab", new RegExp(`^${name}`), inspector()));
  await settle(30);
}
