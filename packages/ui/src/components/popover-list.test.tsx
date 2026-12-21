// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press } from "../test/dom";

import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { PopoverGroup, PopoverItem, PopoverSeparator } from "./popover-list";

afterEach(cleanup);

describe("PopoverItem", () => {
  it("is a button by default, a link when given one", () => {
    const button = renderToStaticMarkup(<PopoverItem>Marketing</PopoverItem>);
    expect(button).toMatch(/^<button type="button"/);
    expect(button).toContain('data-slot="popover-item"');
    expect(button).not.toContain("aria-current");
    const link = renderToStaticMarkup(
      <PopoverItem icon="plus" render={<a href="/new" />}>
        New workspace
      </PopoverItem>,
    );
    expect(link).toMatch(/^<a href="\/new"/);
    expect(link).not.toContain('type="button"');
    expect(link).toContain("<svg");
  });

  it("marks the current choice with aria-current and a check", () => {
    const html = renderToStaticMarkup(<PopoverItem current>All</PopoverItem>);
    expect(html).toContain('aria-current="true"');
    expect(html.match(/<svg/g)).toHaveLength(1);
  });

  it("shows a spinner while its action runs", () => {
    const html = renderToStaticMarkup(
      <PopoverItem current pending>
        All
      </PopoverItem>,
    );
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('data-slot="spinner-mark"');
    expect(html).not.toContain("<svg");
  });

  it("runs onClick", async () => {
    const onClick = vi.fn();
    const { container } = await mount(
      <PopoverItem onClick={onClick}>Sign out</PopoverItem>,
    );
    await click(container.querySelector("button")!);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("disabled as a link: says so, and neither runs nor follows", async () => {
    const onClick = vi.fn();
    const { container } = await mount(
      <PopoverItem disabled onClick={onClick} render={<a href="#elsewhere" />}>
        Status page
      </PopoverItem>,
    );
    const link = container.querySelector("a")!;
    expect(link.getAttribute("aria-disabled")).toBe("true");
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("PopoverGroup", () => {
  it("is a group named by its heading", () => {
    const html = renderToStaticMarkup(
      <PopoverGroup title="Projects">
        <PopoverItem>All</PopoverItem>
      </PopoverGroup>,
    );
    const id = /<p id="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`role="group" aria-labelledby="${id}"`);
    expect(renderToStaticMarkup(<PopoverSeparator />)).toContain(
      'role="separator"',
    );
  });
});

describe("the rows in a popover", () => {
  function Example() {
    return (
      <Popover>
        <PopoverTrigger data-testid="trigger">Open</PopoverTrigger>
        <PopoverContent aria-label="Workspaces">
          <PopoverGroup title="Workspaces">
            <PopoverItem current>Acme</PopoverItem>
            <PopoverItem>Beta</PopoverItem>
          </PopoverGroup>
          <PopoverItem disabled>Busy</PopoverItem>
          <PopoverItem render={<a href="/new" />}>New</PopoverItem>
        </PopoverContent>
      </Popover>
    );
  }

  const rows = () =>
    Array.from(
      document.querySelectorAll<HTMLElement>('[data-slot="popover-item"]'),
    ).map((row) => row.textContent);

  it("move with the arrow keys, wrapping, and skip disabled ones", async () => {
    await mount(<Example />);
    await click(document.querySelector('[data-testid="trigger"]')!);
    expect(rows()).toEqual(["Acme", "Beta", "Busy", "New"]);
    const focused = () => document.activeElement?.textContent;
    (
      document.querySelector('[data-slot="popover-item"]') as HTMLElement
    ).focus();
    expect(focused()).toBe("Acme");
    await press("ArrowDown");
    expect(focused()).toBe("Beta");
    await press("ArrowDown");
    expect(focused()).toBe("New");
    await press("ArrowDown");
    expect(focused()).toBe("Acme");
    await press("ArrowUp");
    expect(focused()).toBe("New");
    await press("Home");
    expect(focused()).toBe("Acme");
    await press("End");
    expect(focused()).toBe("New");
  });

  it("move only between the rows on screen: a row hidden at this width is skipped", async () => {
    // A row shown below 720 px only (`phone:hidden`, display none from
    // there on), as the site frame's "Back to the app" in the account menu.
    await mount(
      <Popover>
        <PopoverTrigger data-testid="trigger">Open</PopoverTrigger>
        <PopoverContent aria-label="Account">
          <PopoverItem data-testid="hidden-row">Back</PopoverItem>
          <PopoverItem>Settings</PopoverItem>
          <PopoverItem>Status</PopoverItem>
        </PopoverContent>
      </Popover>,
    );
    await click(document.querySelector('[data-testid="trigger"]')!);
    document.querySelector<HTMLElement>(
      '[data-testid="hidden-row"]',
    )!.style.display = "none";
    const focused = () => document.activeElement?.textContent;
    const [, settings] = Array.from(
      document.querySelectorAll<HTMLElement>('[data-slot="popover-item"]'),
    );
    settings!.focus();
    await press("ArrowUp");
    expect(focused()).toBe("Status");
    await press("ArrowDown");
    expect(focused()).toBe("Settings");
    await press("End");
    await press("Home");
    expect(focused()).toBe("Settings");
  });
});
