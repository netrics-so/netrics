// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { commonEn } from "@/messages/common/en";
import { studioEn } from "@/messages/studio/en";

import {
  ID,
  allByRole,
  byRole,
  click,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  textWidget,
  type,
} from "../inspector/test-studio";

/*
 * Review mode's slide sheet (spec "Phone, below 720 px: review mode"; web
 * UI redesign, stage 5, Task 20): its changes go into the draft as they
 * are made; Done closes it and saves nothing, so the bar says "Unsaved
 * changes" and Save is offered.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio;
const common = commonEn.common;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  stubStudioBrowser();
  // A phone: 375 px wide.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: [...query.matchAll(/min-(width|height): (\d+)px/g)].every(
      ([, side, px]) => (side === "width" ? 375 : 812) >= Number(px),
    ),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("the slide sheet", () => {
  it("Done closes and the change is in the draft, not saved", async () => {
    const fetch = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response("{}", { status: 503 }),
    );
    vi.stubGlobal("fetch", fetch);
    ({ unmount } = await mountStudio(
      testDashboard([
        { id: ID(5), name: "Sales", widgets: [textWidget(10)] },
        { id: ID(6), name: "Team" },
      ]),
    ));
    await settle();
    const bar = byRole("toolbar", t.bar.label);
    expect(allByRole("button", common.save, bar)).toHaveLength(0);

    await click(byRole("button", "Edit slide 1"));
    const sheet = byRole("dialog", "Slide 1");
    await type(byRole("textbox", t.slideTab.name, sheet), "Revenue");
    const titles = byRole("group", t.review.widgetTitles, sheet);
    await type(allByRole("textbox", undefined, titles)[0]!, "Greeting");
    const writes = () =>
      fetch.mock.calls.filter(
        ([, init]) => init?.method !== undefined && init.method !== "GET",
      );
    await click(byRole("button", common.done, sheet));
    await settle(300);
    expect(allByRole("dialog", "Slide 1")).toHaveLength(0);
    // In the draft: the row says so, the bar offers Save; nothing written.
    const rows = allByRole(
      "listitem",
      undefined,
      byRole("list", t.review.slides),
    );
    expect(rows[0]!.textContent).toContain("Revenue");
    expect(bar.textContent).toContain(t.bar.unsaved);
    expect(allByRole("button", common.save, bar)).toHaveLength(1);
    expect(writes()).toHaveLength(0);

    // The sheet again: the title is the one typed.
    await click(byRole("button", "Edit slide 1"));
    const again = byRole("dialog", "Slide 1");
    expect(
      (
        allByRole(
          "textbox",
          undefined,
          byRole("group", t.review.widgetTitles, again),
        )[0] as HTMLInputElement
      ).value,
    ).toBe("Greeting");
  });

  it("while a save runs, review mode's slides and filter bar are inert, the bar and the banner are not (#1455)", async () => {
    // The save is held: it runs until the test ends.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
        init?.method !== undefined && init.method !== "GET"
          ? new Promise<Response>(() => {})
          : new Response("{}", { status: 503 }),
      ),
    );
    ({ unmount } = await mountStudio(
      testDashboard([
        { id: ID(5), name: "Sales", widgets: [textWidget(10)] },
        { id: ID(6), name: "Team" },
      ]),
    ));
    await settle();
    const edit = byRole("button", "Edit slide 1");
    expect(edit.closest("[inert]")).toBeNull();
    await click(edit);
    const sheet = byRole("dialog", "Slide 1");
    await type(byRole("textbox", t.slideTab.name, sheet), "Revenue");
    await click(byRole("button", common.done, sheet));
    await settle(300);
    const bar = byRole("toolbar", t.bar.label);
    await click(byRole("button", common.save, bar));
    expect(bar.textContent).toContain(common.saving);
    // Nothing that edits the draft takes a press or typing meanwhile.
    expect(byRole("button", "Edit slide 1").closest("[inert]")).not.toBeNull();
    expect(byRole("list", t.review.slides).closest("[inert]")).not.toBeNull();
    expect(bar.closest("[inert]")).toBeNull();
  });
});
