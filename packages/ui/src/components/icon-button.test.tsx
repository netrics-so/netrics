// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  cleanup,
  click,
  expectDisabledWithReason,
  keyboardFocus,
  mount,
  press,
  waitFor,
} from "../test/dom";

import { IconButton } from "./icon-button";

afterEach(cleanup);

describe("IconButton", () => {
  it("is a button named by its label, with a decorative icon", () => {
    const html = renderToStaticMarkup(
      <IconButton icon="pencil" label="Edit" />,
    );
    expect(html).toMatch(/^<button/);
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-label="Edit"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain('data-variant="surface"');
  });

  it("has a ghost variant and keeps native attributes", () => {
    const html = renderToStaticMarkup(
      <IconButton icon="close" label="Close" variant="ghost" disabled />,
    );
    expect(html).toContain('data-variant="ghost"');
    expect(html).toContain('disabled=""');
  });

  it('has the phone 44 px class by default and not with phoneTarget="area"', () => {
    const classes = (html: string) =>
      html.match(/^<button[^>]* class="([^"]*)"/)![1]!.split(" ");
    const plain = renderToStaticMarkup(
      <IconButton icon="pencil" label="Edit" />,
    );
    expect(classes(plain)).toContain("size-10");
    expect(classes(plain)).toContain("max-phone:size-11");
    expect(plain).not.toContain("data-phone-target");
    const area = renderToStaticMarkup(
      <IconButton icon="more" label="More" phoneTarget="area" />,
    );
    expect(classes(area)).not.toContain("max-phone:size-11");
  });

  it('phoneTarget="area" renders the tap-area part and keeps the size class', () => {
    const html = renderToStaticMarkup(
      <IconButton icon="more" label="More" phoneTarget="area" />,
    );
    const classes = html.match(/^<button[^>]* class="([^"]*)"/)![1]!.split(" ");
    expect(html).toContain('data-phone-target="area"');
    // The visible box stays 40 px; a pseudo-element centred on it is the
    // 44 px tap area below 720 px.
    expect(classes).toContain("size-10");
    expect(classes).toContain("relative");
    for (const part of [
      "max-phone:after:absolute",
      "max-phone:after:min-h-11",
      "max-phone:after:min-w-11",
    ])
      expect(classes).toContain(part);
  });

  it("disabled with a reason: focusable, described, shows label and reason, does nothing", async () => {
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    await mount(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <IconButton
          icon="trash"
          label="Delete"
          type="submit"
          disabled
          disabledReason="Only owners can delete"
          onClick={onClick}
          data-testid="remove"
        />
      </form>,
    );
    const button = document.querySelector<HTMLElement>(
      '[data-testid="remove"]',
    )!;
    expect(button.getAttribute("aria-label")).toBe("Delete");
    await expectDisabledWithReason(button, "Only owners can delete");
    expect(
      document.querySelector('[data-slot="tooltip-content"]')?.textContent,
    ).toContain("Delete");
    await click(button);
    await press("Enter", {}, button);
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows its shortcut after the label in the tooltip", async () => {
    await mount(
      <IconButton icon="undo" label="Undo" shortcut="⌘Z" data-testid="undo" />,
    );
    const button = document.querySelector<HTMLElement>('[data-testid="undo"]')!;
    expect(button.getAttribute("aria-label")).toBe("Undo");
    await keyboardFocus(button);
    await waitFor(
      () =>
        document.querySelector(
          '[data-slot="tooltip-content"] [data-slot="kbd"]',
        ) !== null,
    );
    const tooltip = document.querySelector('[data-slot="tooltip-content"]')!;
    expect(tooltip.textContent).toBe("Undo⌘Z");
  });

  it("keeps the focus while it becomes disabled with a reason and enabled again", async () => {
    const view = (state: "on" | "off") => (
      <IconButton
        icon="undo"
        label="Undo"
        data-testid="b"
        disabled={state !== "on"}
        disabledReason="Saving…"
      />
    );
    const { rerender } = await mount(view("on"));
    const first = document.querySelector<HTMLElement>('[data-testid="b"]')!;
    first.focus();
    expect(document.activeElement).toBe(first);
    await rerender(view("off"));
    const disabled = document.querySelector<HTMLElement>('[data-testid="b"]')!;
    // The same element, still focused, now disabled with its reason.
    expect(disabled).toBe(first);
    expect(document.activeElement).toBe(first);
    expect(disabled.getAttribute("aria-disabled")).toBe("true");
    await rerender(view("on"));
    expect(document.querySelector('[data-testid="b"]')).toBe(first);
    expect(document.activeElement).toBe(first);
    expect(first.hasAttribute("aria-disabled")).toBe(false);
  });

  it("asChild renders the link with the button's name, tooltip and look", async () => {
    await mount(
      <IconButton
        asChild
        icon="chevron-left"
        label="Back"
        variant="ghost"
        data-testid="back"
      >
        <a href="#dashboards" className="narrow:hidden" />
      </IconButton>,
    );
    const link = document.querySelector<HTMLElement>('[data-testid="back"]')!;
    // The child itself, not a button around it.
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("#dashboards");
    expect(link.hasAttribute("type")).toBe(false);
    expect(document.querySelector("button")).toBeNull();
    expect(link.getAttribute("aria-label")).toBe("Back");
    expect(link.getAttribute("data-slot")).toBe("icon-button");
    expect(link.getAttribute("data-variant")).toBe("ghost");
    const classes = link.className.split(" ");
    expect(classes).toContain("size-10");
    expect(classes).toContain("rounded-full");
    expect(classes).toContain("max-phone:size-11");
    // The child's own layout class stays.
    expect(classes).toContain("narrow:hidden");
    expect(link.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    await keyboardFocus(link);
    await waitFor(
      () =>
        document.querySelector('[data-slot="tooltip-content"]')?.textContent ===
        "Back",
    );
  });

  it("asChild and disabled: no link at all, an inert span that says why", async () => {
    await mount(
      <IconButton
        asChild
        icon="external-link"
        label="Open the page"
        disabled
        disabledReason="Only owners can open it"
        data-testid="open"
      >
        <a href="#page" />
      </IconButton>,
    );
    expect(document.querySelector("a")).toBeNull();
    const inert = document.querySelector<HTMLElement>('[data-testid="open"]')!;
    expect(inert.tagName).toBe("SPAN");
    expect(inert.getAttribute("role")).toBe("link");
    expect(inert.getAttribute("aria-label")).toBe("Open the page");
    expect(inert.tabIndex).toBe(0);
    await expectDisabledWithReason(inert, "Only owners can open it");
  });

  it("description is the tooltip's second line and describes the control", async () => {
    await mount(
      <IconButton
        icon="plus"
        label="Add slide"
        description="3 slides · 1 min"
        aria-describedby="own"
        data-testid="add"
      />,
    );
    const button = document.querySelector<HTMLElement>('[data-testid="add"]')!;
    expect(button.getAttribute("aria-label")).toBe("Add slide");
    const ids = (button.getAttribute("aria-describedby") ?? "").split(" ");
    // The caller's own description first, then the words.
    expect(ids[0]).toBe("own");
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toContain(
      "3 slides · 1 min",
    );
    // Inside the control, not a sibling: the caller's row keeps one
    // element per button.
    const words = document.getElementById(ids[1]!)!;
    expect(button.contains(words)).toBe(true);
    expect(words.hidden).toBe(true);
    expect(button.parentElement!.children).toHaveLength(1);
    await keyboardFocus(button);
    await waitFor(
      () => document.querySelector('[data-slot="tooltip-content"]') !== null,
    );
    const lines = document.querySelector(
      '[data-slot="tooltip-content"] .flex-col',
    )!.children;
    expect([...lines].map((line) => line.textContent)).toEqual([
      "Add slide",
      "3 slides · 1 min",
    ]);
  });

  it("disabled with a reason, the reason takes the description's line", async () => {
    await mount(
      <IconButton
        icon="plus"
        label="Add slide"
        description="3 slides · 1 min"
        disabled
        disabledReason="A dashboard holds 50 slides at most"
        data-testid="add"
      />,
    );
    const button = document.querySelector<HTMLElement>('[data-testid="add"]')!;
    await expectDisabledWithReason(
      button,
      "A dashboard holds 50 slides at most",
    );
    const ids = (button.getAttribute("aria-describedby") ?? "").split(" ");
    expect(
      ids.map((id) => document.getElementById(id)?.textContent),
    ).not.toContain("3 slides · 1 min");
    expect(
      document.querySelector('[data-slot="tooltip-content"]')?.textContent,
    ).toBe("Add slideA dashboard holds 50 slides at most");
  });

  it("takes children only with asChild (a type error otherwise)", () => {
    const html = renderToStaticMarkup(
      // @ts-expect-error children belong to asChild only
      <IconButton icon="pencil" label="Edit">
        <a href="#x" />
      </IconButton>,
    );
    expect(html).toMatch(/^<button/);
  });
});
