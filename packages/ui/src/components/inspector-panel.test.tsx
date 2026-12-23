// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { act } from "react";

import { cleanup, click, mount } from "../test/dom";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

import { InspectorPanel } from "./inspector-panel";

afterEach(cleanup);

const slot = (name: string) =>
  document.querySelector<HTMLElement>(`[data-slot="${name}"]`);

describe("InspectorPanel", () => {
  it("the footer is outside the scrolling body", async () => {
    await mount(
      <InspectorPanel
        title="Bar chart"
        notes={<p>Content changes apply in every format.</p>}
        footer={<button type="button">Done</button>}
      >
        <input aria-label="Title" />
      </InspectorPanel>,
    );
    const panel = slot("inspector-panel")!;
    const body = slot("inspector-panel-body")!;
    const footer = slot("inspector-panel-footer")!;
    const notes = slot("inspector-panel-notes")!;
    // The body is the one part that scrolls; it fills what is left.
    expect(body.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["overflow-y-auto", "min-h-0", "flex-1"]),
    );
    expect(body.querySelector("input")).not.toBeNull();
    // Footer and notes are the panel's own rows, never inside the body.
    expect(body.contains(footer)).toBe(false);
    expect(body.contains(notes)).toBe(false);
    expect(footer.parentElement).toBe(panel);
    expect(panel.lastElementChild).toBe(footer);
    expect(footer.className.split(/\s+/)).toContain("shrink-0");
    expect(footer.textContent).toBe("Done");
    // The panel fills its region's height and lays its rows in a column.
    expect(panel.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["flex", "flex-col", "h-full", "min-h-0"]),
    );
  });

  it("title is the h2 and description its description", async () => {
    await mount(
      <InspectorPanel
        title="Bar chart"
        description="Column 5, row 2 · 4 × 3"
        icon="dashboard"
        actions={<button type="button">More</button>}
        data-testid="inspector"
      >
        <p>Body</p>
      </InspectorPanel>,
    );
    const heading = document.querySelector("h2")!;
    expect(heading.textContent).toBe("Bar chart");
    const panel = slot("inspector-panel")!;
    expect(panel.getAttribute("data-testid")).toBe("inspector");
    expect(panel.getAttribute("role")).toBe("group");
    expect(panel.getAttribute("aria-labelledby")).toBe(heading.id);
    const described = document.getElementById(
      panel.getAttribute("aria-describedby")!,
    )!;
    expect(described.textContent).toBe("Column 5, row 2 · 4 × 3");
    // The icon is decoration; the actions sit in the head, after the title.
    const head = slot("inspector-panel-head")!;
    expect(head.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    const actions = slot("inspector-panel-actions")!;
    expect(head.contains(actions)).toBe(true);
    expect(actions.textContent).toBe("More");
  });

  it("without notes, description or footer renders none of their parts", async () => {
    await mount(
      <InspectorPanel title="Slide 3">
        <p>Body</p>
      </InspectorPanel>,
    );
    expect(slot("inspector-panel-notes")).toBeNull();
    expect(slot("inspector-panel-footer")).toBeNull();
    expect(slot("inspector-panel")!.hasAttribute("aria-describedby")).toBe(
      false,
    );
  });

  it("pinned stays above the scrolling body and holds the tabs of panels in the body", async () => {
    await mount(
      <Tabs defaultValue="data" className="h-full">
        <InspectorPanel
          title="Bar chart"
          pinned={
            <>
              <input aria-label="Title" />
              <TabsList aria-label="Widget settings">
                <TabsTrigger value="data">Data</TabsTrigger>
                <TabsTrigger value="style">Style</TabsTrigger>
              </TabsList>
            </>
          }
        >
          <TabsContent value="data">Data fields</TabsContent>
          <TabsContent value="style">Style fields</TabsContent>
        </InspectorPanel>
      </Tabs>,
    );
    const body = slot("inspector-panel-body")!;
    const pinned = slot("inspector-panel-pinned")!;
    expect(pinned.parentElement).toBe(slot("inspector-panel"));
    expect(body.contains(pinned)).toBe(false);
    expect(pinned.nextElementSibling).toBe(body);
    expect(pinned.className.split(/\s+/)).toContain("shrink-0");
    expect(pinned.querySelector('[role="tablist"]')).not.toBeNull();
    // The tabs in the pinned row switch the panels in the body.
    const style = [...document.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent === "Style",
    )!;
    await click(style);
    expect(
      body.querySelector('[role="tabpanel"]:not([hidden])')?.textContent,
    ).toBe("Style fields");
  });

  it("the hairline above the body shows only while the body is scrolled", async () => {
    await mount(
      <InspectorPanel title="Rows">
        <p>Fields</p>
      </InspectorPanel>,
    );
    const body = slot("inspector-panel-body")!;
    expect(body.hasAttribute("data-scrolled")).toBe(false);
    expect(body.className.split(/\s+/)).toContain(
      "data-scrolled:border-line-soft",
    );
    await act(async () => {
      body.scrollTop = 40;
      body.dispatchEvent(new Event("scroll"));
    });
    expect(body.hasAttribute("data-scrolled")).toBe(true);
    await act(async () => {
      body.scrollTop = 0;
      body.dispatchEvent(new Event("scroll"));
    });
    expect(body.hasAttribute("data-scrolled")).toBe(false);
  });
});
