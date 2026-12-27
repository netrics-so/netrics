// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import type { StudioAction } from "@/lib/studio-document";

import {
  StudioProvider,
  type StudioContextValue,
} from "../context/studio-context";
import { unfinishedTexts } from "../session/unfinished-texts";
import { slideTargetId, widgetTargetId } from "../shared/studio-targets";
import { StudioProblems } from "./studio-problems";

// The Studio's one problems list (web UI redesign, stage 5, Task 8; spec
// "Problems"): each item leads to its widget, slide or field and reveals
// it first.

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

function studio(overrides: Partial<StudioContextValue> = {}) {
  const actions: StudioAction[] = [];
  const value = {
    dispatch: (action: StudioAction) => actions.push(action),
    setInspectorTab: vi.fn(),
    sheet: "peek",
    setSheet: vi.fn(),
    unfinished: unfinishedTexts(),
    ...overrides,
  } as unknown as StudioContextValue;
  return { value, actions };
}

async function click(name: string) {
  const link = [...document.querySelectorAll("a")].find(
    (entry) => entry.textContent === name,
  );
  if (!link) throw new Error(`no item "${name}"`);
  await act(async () => {
    link.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }),
    );
  });
  return link;
}

describe("StudioProblems", () => {
  it("onReveal selects the slide and the widget and sets the tab", async () => {
    const { value, actions } = studio();
    ({ unmount } = await mountI18n(
      <StudioProvider value={value}>
        <StudioProblems
          title="Fix these first:"
          problems={[
            { slideId: "s2", widgetId: "w9", message: "Overlaps." },
            { slideId: "s3", widgetId: null, message: "Too short." },
            { slideId: null, widgetId: null, message: "Needs a name." },
          ]}
        />
      </StudioProvider>,
    ));
    const overlap = await click("Overlaps.");
    expect(overlap.getAttribute("href")).toBe(`#${widgetTargetId("w9")}`);
    expect(actions).toEqual([
      { type: "selectSlide", slideId: "s2" },
      { type: "selectWidget", widgetId: "w9" },
    ]);
    expect(value.setInspectorTab).toHaveBeenLastCalledWith("data");
    // The tablet's sheet opens to half (below 1,020 px it is the inspector).
    expect(value.setSheet).toHaveBeenLastCalledWith("half");

    actions.length = 0;
    const slide = await click("Too short.");
    expect(slide.getAttribute("href")).toBe(`#${slideTargetId("s3")}`);
    expect(actions).toEqual([
      { type: "selectSlide", slideId: "s3" },
      { type: "selectWidget", widgetId: null },
    ]);
    expect(value.setInspectorTab).toHaveBeenLastCalledWith("slide");
    // A dashboard's problem has no place to lead to: no link.
    expect(
      [...document.querySelectorAll("a")].some(
        (link) => link.textContent === "Needs a name.",
      ),
    ).toBe(false);
  });

  it("leads an unfinished text to its field, on its slide, widget and tab", async () => {
    const { value, actions } = studio({ sheet: "full" });
    value.unfinished.set({
      key: "field:w4:currency",
      widgetId: "w4",
      slideId: "s1",
      tab: "style",
      fieldId: "w4-currency",
      text: "EU",
      label: "Currency",
    });
    ({ unmount } = await mountI18n(
      <StudioProvider value={value}>
        <StudioProblems
          title="Fix these first:"
          problems={[]}
          extra={[
            {
              id: "unfinished:field:w4:currency",
              label: "Finish or clear Currency.",
              target: "w4-currency",
            },
          ]}
        />
      </StudioProvider>,
    ));
    await click("Finish or clear Currency.");
    expect(actions).toEqual([
      { type: "selectSlide", slideId: "s1" },
      { type: "selectWidget", widgetId: "w4" },
    ]);
    expect(value.setInspectorTab).toHaveBeenLastCalledWith("style");
    // A sheet the person put at full stays there.
    expect(value.setSheet).not.toHaveBeenCalled();
  });

  it("renders nothing without problems", async () => {
    ({ unmount } = await mountI18n(
      <StudioProvider value={studio().value}>
        <StudioProblems title="Problems" problems={[]} />
      </StudioProvider>,
    ));
    expect(document.querySelector('[data-slot="issue-list"]')).toBeNull();
  });
});
