// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { DashboardCard, type DashboardCardData } from "./dashboard-card";

const HREF = "/workspaces/ws/dashboards/d1";

function data(overrides: Partial<DashboardCardData> = {}): DashboardCardData {
  return {
    id: "d1",
    name: "Office wall",
    projectId: null,
    version: 1,
    tileCount: 2,
    slideCount: 3,
    widgetCount: 2,
    updatedAt: "2026-10-04T10:00:00.000Z",
    archivedAt: null,
    theme: { builtin: "netrics_dark", id: null, name: "netrics Dark" },
    accent: "#e5572f",
    primaryFormat: "16x9",
    screenCount: 2,
    preview: {
      background: "#07090c",
      surface: "#11141a",
      border: "#23272e",
      widgets: [
        { type: "metric", x: 0, y: 0, w: 3, h: 2 },
        { type: "line", x: 6, y: 4, w: 6, h: 4 },
      ],
    },
    ...overrides,
  };
}

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

async function mount(
  dashboard: DashboardCardData,
  locale: "en" | "de" = "en",
): Promise<HTMLElement> {
  mounted = await mountI18n(
    <DashboardCard
      dashboard={dashboard}
      href={HREF}
      locale={locale}
      data-testid="dashboard-card"
    />,
    locale,
  );
  return document.querySelector<HTMLElement>('[data-testid="dashboard-card"]')!;
}

const chips = (card: HTMLElement) =>
  [...card.querySelectorAll("[data-tone]")].map((chip) => [
    chip.getAttribute("data-tone"),
    chip.textContent,
  ]);

describe("DashboardCard", () => {
  it("is an article whose one link is named by the dashboard's name", async () => {
    const card = await mount(data());
    expect(card.tagName).toBe("ARTICLE");
    const links = card.querySelectorAll("a");
    expect(links).toHaveLength(1);
    expect(links[0]!.textContent).toBe("Office wall");
    expect(links[0]!.getAttribute("href")).toBe(HREF);
    expect(card.querySelector("h3")?.textContent).toBe("Office wall");
  });

  it("draws the first slide, hidden from screen readers, and says the slide count once, in words", async () => {
    const card = await mount(data());
    const thumbnail = card.querySelector('[aria-hidden="true"]');
    expect(thumbnail).not.toBeNull();
    expect(thumbnail!.textContent).not.toContain("3 slides");
    expect(card.textContent!.split("3 slides")).toHaveLength(2);
    // In the description, outside the hidden picture.
    const visible = [...card.querySelectorAll("div")].filter(
      (element) =>
        !element.closest('[aria-hidden="true"]') &&
        element.children.length > 0 &&
        element.textContent?.startsWith("3 slides"),
    );
    expect(visible.length).toBeGreaterThan(0);
    expect(card.textContent).toContain("Changed");
  });

  it("draws an empty first slide as an empty slide, not a dark block", async () => {
    const empty = await mount(
      data({ preview: { ...data().preview, widgets: [] } }),
    );
    expect(
      empty.querySelector('[data-slot="slide-thumbnail-empty"]'),
    ).not.toBeNull();
    await mounted!.unmount();
    mounted = null;
    const filled = await mount(data());
    expect(
      filled.querySelector('[data-slot="slide-thumbnail-empty"]'),
    ).toBeNull();
  });

  it("says where it is shown: On 1 screen, On 2 screens, Not shown", async () => {
    let card = await mount(data({ screenCount: 2 }));
    expect(chips(card)).toEqual([
      ["ok", "On 2 screens"],
      ["neutral", "netrics Dark"],
    ]);
    await mounted!.unmount();
    card = await mount(data({ screenCount: 1 }));
    expect(chips(card)[0]).toEqual(["ok", "On 1 screen"]);
    await mounted!.unmount();
    card = await mount(data({ screenCount: 0 }));
    expect(chips(card)[0]).toEqual(["neutral", "Not shown"]);
  });

  it("calls an archived original Archived, whatever its screens", async () => {
    const card = await mount(
      data({ archivedAt: "2026-12-14T10:00:00.000Z", screenCount: 0 }),
    );
    expect(chips(card)[0]).toEqual(["neutral", "Archived"]);
  });

  it("names a built-in theme in the reader's language and a custom one as saved", async () => {
    let card = await mount(data(), "de");
    expect(chips(card)).toEqual([
      ["ok", "Auf 2 Bildschirmen"],
      ["neutral", "netrics Dunkel"],
    ]);
    await mounted!.unmount();
    card = await mount(
      data({ theme: { builtin: null, id: "t1", name: "Signal" } }),
    );
    expect(chips(card)[1]).toEqual(["neutral", "Signal"]);
  });

  it("marks a template update and an update's copy", async () => {
    let card = await mount(data({ update: "available" }));
    expect(chips(card)[2]).toEqual(["warning", "Update available"]);
    await mounted!.unmount();
    card = await mount(data({ update: "copy" }));
    expect(chips(card)[2]).toEqual(["warning", "Updated copy"]);
    await mounted!.unmount();
    card = await mount(data({ update: "progress" }));
    expect(chips(card)[2]).toEqual(["warning", "Update in progress"]);
  });

  it("a 200-character name keeps one anchor and a title", async () => {
    const long = "Quartalsumsatzübersicht".repeat(10).slice(0, 200);
    const card = await mount(data({ name: long }));
    const links = card.querySelectorAll("a");
    expect(links).toHaveLength(1);
    const link = links[0]!;
    expect(link.textContent).toBe(long);
    // jsdom lays nothing out: the browser would report the cut title.
    const text = link.firstElementChild as HTMLElement;
    Object.defineProperty(text, "scrollHeight", { value: 200 });
    Object.defineProperty(text, "clientHeight", { value: 40 });
    await act(async () => {
      link.focus();
    });
    expect(link.getAttribute("title")).toBe(long);
  });
});
