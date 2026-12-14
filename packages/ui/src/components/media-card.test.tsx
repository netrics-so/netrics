// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { act } from "react";

import { FOCUSABLE } from "#lib/focusable";

import { cleanup, click, mount, press, settle, waitFor } from "../test/dom";

import { DropdownMenuItem } from "./dropdown-menu";
import { MediaCard } from "./media-card";

afterEach(cleanup);

const MEDIA = <div data-testid="media">thumbnail</div>;
const ITEMS = (
  <>
    <DropdownMenuItem icon="pencil">Open in Studio</DropdownMenuItem>
    <DropdownMenuItem icon="trash" tone="danger">
      Delete
    </DropdownMenuItem>
  </>
);

function card(): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    '[data-slot="media-card"]',
  );
  expect(element).not.toBeNull();
  return element!;
}

describe("MediaCard", () => {
  it("is an article named by its title, at the heading level asked for", () => {
    for (const level of [2, 3, 4] as const) {
      const html = renderToStaticMarkup(
        <MediaCard
          media={MEDIA}
          title="Revenue"
          render={<a href="/d/1" />}
          headingLevel={level}
        />,
      );
      expect(html).toMatch(/^<article/);
      const labelledBy = html.match(
        /^<article[^>]*aria-labelledby="([^"]*)"/,
      )?.[1];
      expect(labelledBy).toBeTruthy();
      expect(html).toMatch(
        new RegExp(
          `<h${level}[^>]*id="${labelledBy}"[^>]*>.*Revenue.*</h${level}>`,
        ),
      );
    }
    expect(
      renderToStaticMarkup(<MediaCard media={MEDIA} title="Revenue" />),
    ).toMatch(/<h3/);
  });

  it("the title is the only anchor and its name is the title", async () => {
    await mount(
      <MediaCard
        media={MEDIA}
        title="Revenue"
        render={<a href="/d/1" />}
        description="Changed 5 minutes ago"
        badges={<span>On 2 screens</span>}
        menu={ITEMS}
        menuLabel="Actions for Revenue"
        footer={<span>quiet line</span>}
      />,
    );
    const anchors = card().querySelectorAll("a");
    expect(anchors).toHaveLength(1);
    const link = anchors[0]!;
    expect(link.getAttribute("href")).toBe("/d/1");
    expect(link.getAttribute("data-slot")).toBe("media-card-link");
    expect(link.textContent).toBe("Revenue");
    expect(link.closest("h3")).not.toBeNull();
  });

  it("the menu button is outside the anchor and named by menuLabel", async () => {
    await mount(
      <MediaCard
        media={MEDIA}
        title="Revenue"
        render={<a href="/d/1" />}
        menu={ITEMS}
        menuLabel="Actions for Revenue"
      />,
    );
    const button = card().querySelector<HTMLButtonElement>(
      '[data-slot="media-card-menu"] button',
    )!;
    expect(button).not.toBeNull();
    expect(button.getAttribute("aria-label")).toBe("Actions for Revenue");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.closest("a")).toBeNull();
  });

  it("nothing interactive is inside the anchor", async () => {
    await mount(
      <MediaCard
        media={MEDIA}
        title="Revenue"
        render={<a href="/d/1" />}
        description="Changed 5 minutes ago"
        badges={<span>On 2 screens</span>}
        menu={ITEMS}
        menuLabel="Actions for Revenue"
      />,
    );
    const link = card().querySelector("a")!;
    expect(link.querySelectorAll(FOCUSABLE)).toHaveLength(0);
    // Media, badges and description are siblings of the link, not in it.
    expect(link.querySelector('[data-testid="media"]')).toBeNull();
    expect(link.textContent).not.toContain("On 2 screens");
  });

  it("the menu opens from its button and Escape gives the focus back to it", async () => {
    await mount(
      <MediaCard
        media={MEDIA}
        title="Revenue"
        render={<a href="/d/1" />}
        menu={ITEMS}
        menuLabel="Actions for Revenue"
      />,
    );
    const stand = card().querySelector<HTMLButtonElement>(
      '[data-slot="media-card-menu"] button',
    )!;
    await click(stand);
    await waitFor(() => document.querySelector('[role="menu"]') !== null);
    expect(document.body.textContent).toContain("Open in Studio");
    await press("Escape");
    await waitFor(() => document.querySelector('[role="menu"]') === null);
    const real = card().querySelector<HTMLButtonElement>(
      '[data-slot="media-card-menu"] button',
    )!;
    await waitFor(() => document.activeElement === real);
  });

  it("without render the title is text and footer is the only control", async () => {
    const onClick = vi.fn();
    await mount(
      <MediaCard
        media={MEDIA}
        title="Midnight"
        description="Built-in"
        footer={
          <button type="button" onClick={onClick}>
            Customize
          </button>
        }
      />,
    );
    expect(card().querySelector("a")).toBeNull();
    expect(card().querySelector('[role="link"]')).toBeNull();
    expect(card().querySelector("h3")!.textContent).toBe("Midnight");
    const controls = card().querySelectorAll(FOCUSABLE);
    expect(controls).toHaveLength(1);
    expect(controls[0]!.textContent).toBe("Customize");
    await click(controls[0]!);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("disabledReason renders no anchor and describes the card", async () => {
    await mount(
      <MediaCard
        media={MEDIA}
        title="App Portfolio"
        render={<a href="/templates/app" />}
        disabledReason="Installing templates needs the permission to create dashboards."
      />,
    );
    expect(card().querySelector("a")).toBeNull();
    expect(card().innerHTML).not.toContain("href");
    const reason =
      "Installing templates needs the permission to create dashboards.";
    const describedBy = card().getAttribute("aria-describedby")!;
    expect(document.getElementById(describedBy)?.textContent).toBe(reason);
    expect(card().getAttribute("data-disabled")).toBe("true");
    // The title stays a stop in the tab order, a link that cannot be
    // followed, described by the reason (as CardLink and Button).
    const title = card().querySelector<HTMLElement>('[role="link"]')!;
    expect(title.getAttribute("aria-disabled")).toBe("true");
    expect(title.tabIndex).toBe(0);
    expect(title.getAttribute("aria-describedby")).toBe(describedBy);
    expect(title.textContent).toBe("App Portfolio");
  });

  it("a 200-character title without spaces is cut with its title attribute", async () => {
    const long = "Umsatzübersicht".repeat(14).slice(0, 200);
    expect(long).toHaveLength(200);
    await mount(
      <MediaCard media={MEDIA} title={long} render={<a href="/d/1" />} />,
    );
    const text = card().querySelector<HTMLElement>('[data-slot="truncate"]')!;
    expect(text.closest("a")).not.toBeNull();
    expect(text.className).toContain("text-ellipsis");
    // jsdom lays nothing out: the browser would report the cut.
    Object.defineProperty(text, "scrollWidth", { value: 1600 });
    Object.defineProperty(text, "clientWidth", { value: 240 });
    await act(async () => {
      text.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      text.dispatchEvent(new PointerEvent("pointerenter"));
    });
    await settle();
    expect(text.getAttribute("title")).toBe(long);
    // The link's name is still the whole title.
    expect(card().querySelector("a")!.textContent).toBe(long);
  });

  it("passes native attributes to its article", () => {
    const html = renderToStaticMarkup(
      <MediaCard
        media={MEDIA}
        title="Revenue"
        render={<a href="/d/1" />}
        id="card-1"
        data-testid="dashboard-card"
        aria-describedby="extra"
      />,
    );
    expect(html).toMatch(/^<article[^>]*id="card-1"/);
    expect(html).toMatch(/^<article[^>]*data-testid="dashboard-card"/);
    expect(html).toMatch(/^<article[^>]*aria-describedby="extra"/);
  });

  it("joins a caller's aria-describedby with the disabled reason", () => {
    const html = renderToStaticMarkup(
      <MediaCard
        media={MEDIA}
        title="Revenue"
        disabledReason="No access"
        aria-describedby="extra"
      />,
    );
    expect(html).toMatch(/^<article[^>]*aria-describedby="extra [^"]+"/);
  });
});
