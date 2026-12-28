// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { act, type ReactNode } from "react";

import { FOCUSABLE } from "#lib/focusable";

import { cleanup, click, mount, press, settle, waitFor } from "../test/dom";

import { Button } from "./button";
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

  it("on phones its menu button keeps its 40 px box with a 44 px tap area; the footer adds 44 px only to a bare link", async () => {
    await mount(
      <MediaCard
        media={MEDIA}
        title="Revenue"
        render={<a href="/d/1" />}
        menu={ITEMS}
        menuLabel="Actions for Revenue"
        footer={
          <>
            <Button size="small">Customize</Button>
            <a href="/help">Help</a>
          </>
        }
      />,
    );
    const menu = card().querySelector<HTMLElement>(
      '[data-slot="media-card-menu"] button',
    )!;
    // RowMenu's "area" target (#1185), as a table row's menu.
    expect(menu.dataset.phoneTarget).toBe("area");
    expect(menu.className.split(/\s+/)).toContain("max-phone:after:min-h-11");
    expect(menu.className.split(/\s+/)).not.toContain("max-phone:size-11");
    const footer = card().querySelector<HTMLElement>(
      '[data-slot="media-card-footer"]',
    )!;
    const classes = footer.className.split(/\s+/);
    // The Button brings its own phone height; the rule is for bare links.
    expect(classes).toContain(
      "max-phone:[&_a:not([data-slot=button])]:min-h-11",
    );
    expect(classes.some((c) => c.includes(":is(button,a)"))).toBe(false);
    expect(
      footer.querySelector('[data-slot="button"]')!.className.split(/\s+/),
    ).toContain("max-phone:min-h-11");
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

  it("disabled with a reason renders no anchor, stays a tab stop and describes the card", async () => {
    const reason =
      "Installing templates needs the permission to create dashboards.";
    await mount(
      <MediaCard
        media={MEDIA}
        title="App Portfolio"
        render={<a href="/templates/app" />}
        disabled
        disabledReason={reason}
      />,
    );
    expect(card().querySelector("a")).toBeNull();
    expect(card().innerHTML).not.toContain("href");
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

  it("disabled without a reason is a dimmed link that leaves the tab order", async () => {
    await mount(
      <MediaCard
        media={MEDIA}
        title="App Portfolio"
        render={<a href="/templates/app" />}
        disabled
      />,
    );
    expect(card().querySelector("a")).toBeNull();
    expect(card().getAttribute("data-disabled")).toBe("true");
    expect(card().hasAttribute("aria-describedby")).toBe(false);
    const title = card().querySelector<HTMLElement>('[role="link"]')!;
    expect(title.getAttribute("aria-disabled")).toBe("true");
    expect(title.hasAttribute("tabindex")).toBe(false);
    expect(card().querySelectorAll(FOCUSABLE)).toHaveLength(0);
  });

  it("a reason without disabled is ignored, as on CardLink", async () => {
    await mount(
      <MediaCard
        media={MEDIA}
        title="App Portfolio"
        render={<a href="/templates/app" />}
        disabledReason="Not shown"
      />,
    );
    const link = card().querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/templates/app");
    expect(card().hasAttribute("data-disabled")).toBe(false);
    expect(card().hasAttribute("aria-describedby")).toBe(false);
    expect(card().textContent).not.toContain("Not shown");
  });

  it("disabled without render is plain text, not a link", async () => {
    await mount(
      <MediaCard
        media={MEDIA}
        title="Daylight"
        disabled
        disabledReason="Viewers cannot customize themes."
      />,
    );
    expect(card().querySelector('[role="link"]')).toBeNull();
    expect(card().querySelector("h3")!.textContent).toBe("Daylight");
    const describedBy = card().getAttribute("aria-describedby")!;
    expect(document.getElementById(describedBy)?.textContent).toBe(
      "Viewers cannot customize themes.",
    );
  });

  it("a long title wraps to two lines, hyphenated, and stays whole for assistive technology", async () => {
    const long =
      "Abonnementumsätze und Kündigungsraten aller Storefronts und Regionen im Monatsvergleich";
    await mount(
      <MediaCard media={MEDIA} title={long} render={<a href="/d/1" />} />,
    );
    const link = card().querySelector<HTMLAnchorElement>("a")!;
    const text = link.querySelector<HTMLElement>(
      '[data-slot="media-card-title"]',
    )!;
    // Two lines at most, broken at words and hyphenated in the page's
    // language; never cut to one line (nowrap).
    expect(text.className).toContain("line-clamp-2");
    expect(text.className).toContain("hyphens-auto");
    expect(text.className).toContain("break-words");
    expect(text.className).not.toMatch(/nowrap|truncate|text-ellipsis/);
    // The whole title is the link's content and name.
    expect(link.textContent).toBe(long);
    // Not cut: no title tooltip.
    Object.defineProperty(text, "scrollHeight", {
      value: 40,
      configurable: true,
    });
    Object.defineProperty(text, "clientHeight", {
      value: 40,
      configurable: true,
    });
    await act(async () => {
      card().dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    });
    await settle();
    expect(link.hasAttribute("title")).toBe(false);
  });

  it("a 200-character title without spaces is cut after two lines with its title attribute", async () => {
    const long = "Umsatzübersicht".repeat(14).slice(0, 200);
    expect(long).toHaveLength(200);
    await mount(
      <MediaCard media={MEDIA} title={long} render={<a href="/d/1" />} />,
    );
    const link = card().querySelector<HTMLAnchorElement>("a")!;
    const text = link.querySelector<HTMLElement>(
      '[data-slot="media-card-title"]',
    )!;
    expect(text.className).toContain("line-clamp-2");
    // jsdom lays nothing out: the browser would report the cut.
    Object.defineProperty(text, "scrollHeight", { value: 200 });
    Object.defineProperty(text, "clientHeight", { value: 40 });
    // Pointed at anywhere on the card (the link covers it), or focused.
    await act(async () => {
      card().dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    });
    await settle();
    expect(link.getAttribute("title")).toBe(long);
    expect(link.textContent).toBe(long);
  });

  it("the title shows its whole text when the link takes the keyboard focus", async () => {
    const long = "Umsatzübersicht".repeat(14).slice(0, 200);
    await mount(
      <MediaCard media={MEDIA} title={long} render={<a href="/d/1" />} />,
    );
    const link = card().querySelector<HTMLAnchorElement>("a")!;
    const text = link.querySelector<HTMLElement>(
      '[data-slot="media-card-title"]',
    )!;
    Object.defineProperty(text, "scrollHeight", { value: 200 });
    Object.defineProperty(text, "clientHeight", { value: 40 });
    await act(async () => link.focus());
    await settle();
    expect(link.getAttribute("title")).toBe(long);
  });

  it("a conditional menu: menu undefined with its label renders no button", () => {
    const items: ReactNode = undefined;
    const html = renderToStaticMarkup(
      <MediaCard
        media={MEDIA}
        title="Revenue"
        render={<a href="/d/1" />}
        menu={items}
        menuLabel="Actions for Revenue"
      />,
    );
    expect(html).not.toContain("media-card-menu");
    expect(html).not.toContain("<button");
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
        disabled
        disabledReason="No access"
        aria-describedby="extra"
      />,
    );
    expect(html).toMatch(/^<article[^>]*aria-describedby="extra [^"]+"/);
  });

  it("a chosen card: `selected` rings it in the accent; a pressable button as its render chooses it (stage 5, Task 13)", async () => {
    let chosen = 0;
    await mount(
      <MediaCard
        media={MEDIA}
        title="Logo.png"
        description="512 × 512"
        selected
        render={
          <button type="button" aria-pressed onClick={() => (chosen += 1)} />
        }
        footer={<Button variant="ghost">Delete</Button>}
      />,
    );
    expect(card().getAttribute("data-selected")).toBe("true");
    expect(card().className.split(/\s+/)).toContain("ring-accent");
    const link = card().querySelector<HTMLElement>(
      '[data-slot="media-card-link"]',
    )!;
    expect(link.tagName).toBe("BUTTON");
    expect(link.getAttribute("aria-pressed")).toBe("true");
    expect(link.textContent).toBe("Logo.png");
    await click(link);
    expect(chosen).toBe(1);
    await cleanup();
    await mount(
      <MediaCard
        media={MEDIA}
        title="Spare.png"
        render={<button type="button" />}
      />,
    );
    expect(card().getAttribute("data-selected")).toBeNull();
    expect(card().className.split(/\s+/)).not.toContain("ring-accent");
  });

  it("a title drawn on a button starts where its size line does, not centred", async () => {
    await mount(
      <MediaCard
        media={MEDIA}
        title="A picture with a name long enough for two lines.png"
        description="512 × 512"
        render={<button type="button" aria-pressed={false} />}
      />,
    );
    const button = card().querySelector<HTMLElement>(
      '[data-slot="media-card-link"]',
    )!;
    // A button centres its text by default (text-align: center): the
    // stretched title takes the start, as a link's does.
    expect(button.className.split(/\s+/)).toContain("text-start");
  });
});
