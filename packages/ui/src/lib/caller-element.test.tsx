// @vitest-environment jsdom
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { Button } from "#components/button";
import { CardLink } from "#components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#components/dropdown-menu";
import { Field } from "#components/field";
import { Input } from "#components/input";
import { MediaCard } from "#components/media-card";
import { PageHeader } from "#components/page-header";
import { Stepper } from "#components/stepper";
import { LinkTab, LinkTabs } from "#components/tabs";
import { Tooltip } from "#components/tooltip";

import { cleanup, click, mount, waitFor } from "../test/dom";
import { fromServer } from "../test/server-element";

import { callerElement } from "./caller-element";

/*
 * Elements a Server Component built reach a client component of this
 * package as lazy references in development (#1227). Each component that
 * reads, clones or passes on a caller's element renders one, on the
 * server (react-dom/server, as `next dev` does) and in the DOM.
 */

afterEach(cleanup);

describe("callerElement", () => {
  it("resolves a lazy reference to its element, props and all", () => {
    const element = callerElement<{ href: string }>(
      fromServer(<a href="/docs" />),
    );
    expect(element?.type).toBe("a");
    expect(element?.props.href).toBe("/docs");
  });

  it("returns a plain element as it is, and null for text, nothing or several", () => {
    expect(callerElement(<b />)?.type).toBe("b");
    expect(callerElement("text")).toBeNull();
    expect(callerElement(null)).toBeNull();
    expect(callerElement([<b key="1" />, <i key="2" />])).toBeNull();
  });
});

describe("a caller's element from a Server Component, rendered on the server", () => {
  it("Stepper: a done step's link", () => {
    const html = renderToString(
      <Stepper
        label="Steps"
        compactText="Step 2 of 2"
        stateLabels={{ done: "done", upcoming: "upcoming" }}
        steps={[
          {
            id: "a",
            label: "Choose",
            state: "done",
            render: fromServer(<a href="/one" />),
          },
          { id: "b", label: "Connect", state: "current" },
        ]}
      />,
    );
    expect(html).toMatch(
      /<a[^>]*href="\/one"[^>]*data-slot="stepper-link"|<a[^>]*data-slot="stepper-link"[^>]*href="\/one"/,
    );
    expect(html).toContain("Choose");
  });

  it("Button asChild: the link child", () => {
    const html = renderToString(
      <Button asChild variant="secondary">
        {fromServer(<a href="/back">Back</a>)}
      </Button>,
    );
    expect(html).toMatch(/<a[^>]*href="\/back"/);
    expect(html).toContain('data-slot="button"');
    expect(html).toContain("Back");
  });

  it("Button asChild, disabled: the inert stand-in keeps the child's text", () => {
    const html = renderToString(
      <Button asChild disabled>
        {fromServer(<a href="/back">Back</a>)}
      </Button>,
    );
    expect(html).not.toContain("href=");
    expect(html).toContain("Back");
  });

  it("CardLink: the card's link", () => {
    const html = renderToString(
      <CardLink render={fromServer(<a href="/source" />)} title="Website" />,
    );
    expect(html).toMatch(/<a[^>]*href="\/source"/);
    expect(html).toContain("Website");
  });

  it("MediaCard: the title's link", () => {
    const html = renderToString(
      <MediaCard
        media={null}
        title="Sales"
        render={fromServer(<a href="/dashboards/1" />)}
      />,
    );
    expect(html).toMatch(/<a[^>]*href="\/dashboards\/1"/);
  });

  it("LinkTab: the tab's link", () => {
    const html = renderToString(
      <LinkTabs label="Source">
        <LinkTab render={fromServer(<a href="?tab=sync" />)} current>
          Sync
        </LinkTab>
      </LinkTabs>,
    );
    expect(html).toMatch(/<a[^>]*href="\?tab=sync"/);
    expect(html).toContain('aria-current="page"');
  });

  it("Field: its control", () => {
    const html = renderToString(
      <Field label="Name">{fromServer(<Input name="name" />)}</Field>,
    );
    expect(html).toMatch(/<input[^>]*name="name"/);
    expect(html).toMatch(/<label[^>]*for="[^"]+"/);
  });

  it("PageHeader: a link action", () => {
    const html = renderToString(
      <PageHeader
        title="Sources"
        actions={[{ label: "Guide", render: fromServer(<a href="/docs" />) }]}
        moreLabel="More"
      />,
    );
    expect(html).toMatch(/<a[^>]*href="\/docs"/);
  });

  it("Tooltip: its trigger", () => {
    const html = renderToString(
      <Tooltip content="Copy">
        {fromServer(<button type="button">Copy</button>)}
      </Tooltip>,
    );
    expect(html).toMatch(/<button[^>]*>Copy<\/button>/);
  });
});

describe("a caller's element from a Server Component, in the DOM", () => {
  it("DropdownMenuItem: a link item", async () => {
    await mount(
      <DropdownMenu>
        <DropdownMenuTrigger render={<button type="button">Open</button>} />
        <DropdownMenuContent>
          <DropdownMenuItem render={fromServer(<a href="/docs" />)}>
            Guide
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    await click(document.querySelector("button")!);
    await waitFor(() => document.querySelector('[role="menu"]') !== null);
    const item = document.querySelector<HTMLElement>('[role="menuitem"]')!;
    expect(item.tagName).toBe("A");
    expect(item.getAttribute("href")).toBe("/docs");
  });

  it("Stepper: the link is a link in the DOM too", async () => {
    await mount(
      <Stepper
        label="Steps"
        compactText="Step 2 of 2"
        stateLabels={{ done: "done", upcoming: "upcoming" }}
        steps={[
          {
            id: "a",
            label: "Choose",
            state: "done",
            render: fromServer(<a href="/one" />),
          },
          { id: "b", label: "Connect", state: "current" },
        ]}
      />,
    );
    const link = document.querySelector<HTMLAnchorElement>(
      '[data-slot="stepper-link"]',
    )!;
    expect(link.getAttribute("href")).toBe("/one");
  });
});
