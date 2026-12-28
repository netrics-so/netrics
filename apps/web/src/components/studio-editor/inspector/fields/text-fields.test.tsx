// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import { accessibleDescription, allByRole, byRole } from "@/test/roles";
import { renderI18n } from "@/lib/i18n/test-render";

import {
  ID,
  click,
  inspector,
  settle,
  stubStudioBrowser,
  type,
  focusOn,
  undoAll,
} from "../test-studio";
import {
  captureSaves,
  openOn,
  studioBar,
  tabPanel,
} from "./family-test-harness";
import { TextPreview } from "./text-fields";

/*
 * A text widget's fields (spec "Per type"; web UI redesign, stage 5, Task
 * 17), in the real Studio, by role and name: the Text with its count and
 * preview, a text past 500 characters held as unfinished, Size and Align.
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

const text = (value = "## Wurfel\n**Daily** <b>numbers</b>") =>
  ({
    type: "text",
    id: ID(11),
    x: 0,
    y: 0,
    w: 4,
    h: 2,
    title: null,
    text: value,
    options: { size: "heading", align: "center" },
  }) as unknown as DashboardWidget;

describe("a text's Content tab", () => {
  it("counts the characters and previews the text without HTML", async () => {
    unmount = await openOn(text(), "Content");
    const field = byRole("textbox", "Text", tabPanel());
    expect(accessibleDescription(field)).toContain("34/500 characters");
    const preview = byRole("group", "Preview", tabPanel());
    expect(preview.querySelector("strong")?.textContent).toBe("Daily");
    expect(preview.textContent).toContain("<b>numbers</b>");
    await type(field, "Hello");
    expect(accessibleDescription(field)).toContain("5/500 characters");
    expect(byRole("group", "Preview", tabPanel()).textContent).toBe("Hello");
  });

  it("a text past 500 characters is held, Save says so and leads to it; deleting the widget takes it along", async () => {
    unmount = await openOn(text("Short"), "Content");
    const field = byRole("textbox", "Text", tabPanel());
    await type(field, "x".repeat(501));
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(field)).toContain("At most 500 characters");
    // Screens keep the last text that fitted.
    expect(byRole("group", "Preview", tabPanel()).textContent).toBe("Short");
    const sent = captureSaves();
    await click(byRole("button", "Save", studioBar()));
    await settle();
    expect(sent).toHaveLength(0);
    await click(byRole("link", "Finish or clear “Text”."));
    await settle(50);
    expect(document.activeElement).toBe(byRole("textbox", "Text", tabPanel()));
    await click(byRole("button", "Delete widget", inspector()));
    await click(byRole("button", "Save", studioBar()));
    await settle(50);
    expect(document.body.textContent).not.toContain("Finish or clear “Text”.");
  });

  it("a held text goes dormant when the widget changes type", async () => {
    unmount = await openOn(text("Short"), "Content");
    await type(byRole("textbox", "Text", tabPanel()), "x".repeat(501));
    await click(byRole("button", "Save", studioBar()));
    await settle();
    expect(document.body.textContent).toContain("Finish or clear “Text”.");
    await click(byRole("combobox", "Type", inspector()));
    await click(byRole("option", /^Clock/));
    await click(byRole("button", "Save", studioBar()));
    await settle();
    expect(document.body.textContent).not.toContain("Finish or clear “Text”.");
  });

  it("the preview renders headings, bold and italic, links and HTML as typed", () => {
    const html = renderI18n(
      <TextPreview text={"# Big\n## Wurfel\n*it* <a href=x>y</a>"} />,
    );
    expect(html).toContain("Big");
    expect(html).toContain("<em>it</em>");
    expect(html).toContain("&lt;a href=x&gt;y&lt;/a&gt;");
  });
});

describe("a text's Style tab", () => {
  it("Size and Align are segmented controls; Align shows icons named Left, Centre, Right", async () => {
    unmount = await openOn(text(), "Style");
    const size = byRole("radiogroup", "Size", tabPanel());
    expect(
      allByRole("radio", undefined, size).map((radio) => radio.textContent),
    ).toEqual(["Body", "Heading", "Display"]);
    expect(byRole("radio", "Heading", size).getAttribute("aria-checked")).toBe(
      "true",
    );
    const align = byRole("radiogroup", "Align", tabPanel());
    const centre = byRole("radio", "Centre", align);
    expect(centre.getAttribute("aria-checked")).toBe("true");
    expect(centre.querySelector("svg")).not.toBeNull();
    await click(byRole("radio", "Right", align));
    expect(document.body.textContent).toContain("Unsaved changes");
  });
});

/*
 * Fix round 1 (B-I3, Minor 1): the error past the limit stays the same
 * text while typing (a live line is not re-read on every key), the count
 * is a quiet description, one polite line says when the limit is
 * crossed either way, and the markdown help describes the textarea.
 */
describe("the text's limit, heard once (fix round 1)", () => {
  it("the error is stable past 500; the count and the help describe the field; crossing back is announced once", async () => {
    unmount = await openOn(text("Short"), "Content");
    const field = () => byRole("textbox", "Text", tabPanel());
    expect(accessibleDescription(field())).toContain("# and ## start headings");
    await type(field(), "x".repeat(501));
    const errorOf = () =>
      [
        ...tabPanel().querySelectorAll(
          '[aria-live], [role="status"], [role="alert"]',
        ),
      ]
        .map((element) => element.textContent?.trim() ?? "")
        .filter(Boolean);
    const first = errorOf();
    expect(first.join(" ")).toContain("At most 500 characters.");
    expect(first.join(" ")).not.toContain("501");
    await type(field(), "x".repeat(502));
    expect(errorOf()).toEqual(first);
    expect(accessibleDescription(field())).toContain("502/500 characters");
    expect(accessibleDescription(field())).toContain("# and ## start headings");
    await type(field(), "x".repeat(499));
    expect(errorOf().join(" ")).toContain("Within 500 characters again.");
    await type(field(), "x".repeat(498));
    expect(errorOf().join(" ")).toContain("Within 500 characters again.");
    expect(errorOf().join(" ")).not.toContain("498");
  });
});

describe("one Undo per action in the text editor (#1466)", () => {
  it("the text typed joins one step; Size and Align are one each", async () => {
    unmount = await openOn(text("Hi"), "Content");
    const field = byRole("textbox", "Text", tabPanel());
    await focusOn(field);
    await type(field, "Hi!");
    await type(field, "Hi!!");
    await type(field, "Hi!!!");
    await click(byRole("tab", /^Style/, inspector()));
    await click(byRole("radio", "Body", byRole("radiogroup", "Size")));
    await click(byRole("radio", "Right", byRole("radiogroup", "Align")));
    expect(await undoAll()).toBe(3);
  });
});
