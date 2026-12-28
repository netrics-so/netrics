// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { commonEn } from "@/messages/common/en";
import { studioEn } from "@/messages/studio/en";

import {
  ID,
  allByRole,
  byRole,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  textWidget,
  type,
} from "../inspector/test-studio";
import { deferred } from "../test-hook";

/*
 * What the Studio says while a save runs, in the whole editor (spec "The
 * bar", call 8): Save, Undo, Redo and Discard changes are disabled with
 * the reason "Saving…", and the reasons go with the save. And what the
 * stage's Customize says it does ("Arrange 9:16 by hand") beside a
 * format laid out automatically.
 */

const api = vi.hoisted(() => ({ saveDashboard: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));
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
  api.saveDashboard.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** What a control's `aria-describedby` says (its reason), or "". */
function reason(control: HTMLElement): string {
  return (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ")
    .trim();
}

describe("while a save runs", () => {
  it("Save, Undo, Redo and Discard changes say “Saving…”, and the reasons go with the save", async () => {
    const board = testDashboard([{ id: ID(5), widgets: [textWidget(10)] }]);
    ({ unmount } = await mountStudio(board));
    await settle();
    const bar = () => byRole("toolbar", t.bar.label);
    // Two edits, the second undone: Undo and Redo both have something to
    // do, and the draft has a change to save.
    await type(byRole("textbox", t.slideTab.name, inspector()), "Revenue");
    await click(byRole("switch", t.slideTab.showOnScreens, inspector()));
    await click(byRole("button", t.editor.undo, bar()));
    const answer = deferred<unknown>();
    api.saveDashboard.mockReturnValue(answer.promise);
    await click(byRole("button", common.save, bar()));
    expect(api.saveDashboard).toHaveBeenCalledOnce();
    for (const label of [common.save, t.editor.undo, t.editor.redo]) {
      const control = byRole("button", label, bar());
      // Disabled one way or the other: a missing attribute is no pass.
      expect(
        control.getAttribute("aria-disabled") === "true" ||
          control.hasAttribute("disabled"),
      ).toBe(true);
      expect(reason(control)).toBe(common.saving);
    }
    await click(byRole("button", t.bar.more, bar()));
    const discard = byRole("menuitem", t.bar.discard);
    expect(discard.getAttribute("aria-disabled")).toBe("true");
    expect(reason(discard)).toBe(common.saving);
    // The save answers: no reason says "Saving…" any more.
    await settle();
    answer.resolve({ dashboard: { ...board, name: "Sales", version: 2 } });
    await settle(20);
    for (const control of allByRole("button", undefined, bar()))
      expect(reason(control)).not.toBe(common.saving);
  });
});

describe("Customize", () => {
  it("says what it does beside a format laid out automatically", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(5), widgets: [textWidget(10)] }]),
    ));
    await settle();
    const stage = document.querySelector<HTMLElement>(
      '[data-testid="studio-stage"]',
    )!;
    const portrait = allByRole("tab", undefined, stage).find((tab) =>
      tab.textContent?.includes("9:16"),
    )!;
    await click(portrait);
    const customize = byRole("button", t.formats.customize, stage);
    expect(reason(customize)).toBe(
      t.formats.customizeHelp.replace("{ratio}", "9:16"),
    );
  });
});
