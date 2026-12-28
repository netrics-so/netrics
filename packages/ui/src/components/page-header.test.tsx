// @vitest-environment jsdom
import { act, lazy } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  cleanup,
  click,
  expectDisabledWithReason,
  mount,
  waitFor,
} from "../test/dom";

import { Page } from "./page";
import { Breadcrumb, PageHeader, type PageActions } from "./page-header";

/*
 * IntersectionObserver is not in jsdom: a stand-in that records what it
 * observes and lets a test say where the title is.
 */
type Entry = Pick<
  IntersectionObserverEntry,
  "isIntersecting" | "boundingClientRect" | "rootBounds" | "target"
>;
class FakeObserver {
  static all: FakeObserver[] = [];
  targets: Element[] = [];
  disconnected = false;
  constructor(
    public callback: (entries: Entry[]) => void,
    public options: IntersectionObserverInit = {},
  ) {
    FakeObserver.all.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  disconnect() {
    this.disconnected = true;
  }
  unobserve() {}
  takeRecords() {
    return [];
  }
}

const rect = (top: number) => ({ top, bottom: top + 34 }) as DOMRectReadOnly;

/**
 * What it watches moved: above the container's top (scrolled away) or in
 * view. By default everything it watches moves together (the title and
 * the header's primary action side by side); `only` moves one of them.
 */
async function titleAt(where: "above" | "in-view", only?: "title" | "primary") {
  const observer = FakeObserver.all.at(-1)!;
  const targets = observer.targets.filter(
    (target) => !only || (only === "title") === (target.tagName === "H1"),
  );
  await act(async () => {
    observer.callback(
      targets.map((target) =>
        where === "above"
          ? {
              target,
              isIntersecting: false,
              boundingClientRect: rect(-200),
              rootBounds: rect(56),
            }
          : {
              target,
              isIntersecting: true,
              boundingClientRect: rect(80),
              rootBounds: rect(56),
            },
      ),
    );
  });
}

beforeEach(() => {
  FakeObserver.all = [];
  vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(async () => {
  await cleanup();
  vi.unstubAllGlobals();
});

const bar = () =>
  document.querySelector<HTMLElement>('[data-slot="page-bar"]')!;
const header = () =>
  document.querySelector<HTMLElement>('[data-slot="page-header"]')!;
const buttons = (root: ParentNode, name: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].filter(
    (button) => button.textContent === name,
  );

function Example({ onExport = () => {} }: { onExport?: () => void }) {
  return (
    <Page>
      <PageHeader
        breadcrumb={
          <Breadcrumb label="Breadcrumb" items={["Data", "Sources"]} />
        }
        title="Connected sources"
        description="12 sources feeding 9 dashboards"
        actions={[
          { label: "Sync all", icon: "refresh" },
          { label: "Export", icon: "copy", onClick: onExport },
        ]}
        moreLabel="More actions"
        primaryAction={<button type="button">Add source</button>}
      />
      <p>Body</p>
    </Page>
  );
}

describe("PageHeader on the server", () => {
  it("has one h1 with the title; the pinned bar repeats it without a heading", () => {
    const html = renderToStaticMarkup(<Example />);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Connected sources<\/h1>/);
    expect(html.match(/Connected sources/g)).toHaveLength(2);
    expect(html.match(/<h[1-6][ >]/g)).toHaveLength(1);
  });

  it("renders the bar hidden and inert until the title scrolls away", () => {
    const html = renderToStaticMarkup(<Example />);
    expect(html).toMatch(/<div data-slot="page-bar"[^>]*\binert=""/);
    expect(html).not.toMatch(/data-slot="page-bar"[^>]*data-pinned/);
    // The bar's copy of the title is not read out a second time.
    expect(html).toMatch(/<p aria-hidden="true"[^>]*>Connected sources<\/p>/);
  });

  it("a breadcrumb link takes a 44 × 44 px tap area on phones, its look unchanged", () => {
    const html = renderToStaticMarkup(
      <Breadcrumb
        label="Breadcrumb"
        items={[
          <a key="data" href="/data">
            Data
          </a>,
          "Sources",
        ]}
      />,
    );
    const wrapper = html.match(/<span class="([^"]*)"><a href="\/data"/)?.[1];
    expect(wrapper).toBeDefined();
    const classes = wrapper!.replaceAll("&amp;", "&").split(/\s+/);
    // The link's ::after, centred on it, at least 44 × 44 px (as a
    // Button's phoneTarget="area", lib/phone-target.ts).
    for (const name of [
      "[&_a]:relative",
      "max-phone:[&_a]:after:absolute",
      "max-phone:[&_a]:after:top-1/2",
      "max-phone:[&_a]:after:left-1/2",
      "max-phone:[&_a]:after:size-full",
      "max-phone:[&_a]:after:min-h-11",
      "max-phone:[&_a]:after:min-w-11",
      "max-phone:[&_a]:after:-translate-x-1/2",
      "max-phone:[&_a]:after:-translate-y-1/2",
    ])
      expect(classes).toContain(name);
  });

  it("shows breadcrumb and meta", () => {
    const html = renderToStaticMarkup(<Example />);
    expect(html).toMatch(/<nav aria-label="Breadcrumb"/);
    expect(html).toContain(">Data<");
    expect(html).toContain("12 sources feeding 9 dashboards");
  });

  it("renders secondary actions as buttons and an overflow menu button for phones", () => {
    const html = renderToStaticMarkup(<Example />);
    expect(html).toContain("Sync all");
    expect(html).toMatch(
      /aria-label="More actions"[^>]*aria-haspopup="menu"|aria-haspopup="menu"[^>]*aria-label="More actions"/,
    );
  });

  it("leaves out what it is not given", () => {
    const html = renderToStaticMarkup(<PageHeader title="Overview" />);
    expect(html).not.toContain("<nav");
    expect(html).not.toContain("aria-haspopup");
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
  });
});

describe("PageHeader in the browser", () => {
  it("watches the title and the primary action inside the nearest scroll container", async () => {
    const container = document.createElement("main");
    container.style.overflowY = "auto";
    document.body.append(container);
    const { createRoot } = await import("react-dom/client");
    const root = createRoot(container);
    await act(async () => root.render(<Example />));
    const observer = FakeObserver.all.at(-1)!;
    expect(observer.options.root).toBe(container);
    expect(observer.targets).toHaveLength(2);
    expect(observer.targets[0]).toBe(container.querySelector("h1"));
    // The header's copy of the primary action (the bar's comes first).
    expect(
      observer.targets[1]!.closest('[data-slot="page-header"]'),
    ).not.toBeNull();
    expect(buttons(observer.targets[1]!, "Add source")).toHaveLength(1);
    await act(async () => root.unmount());
    expect(observer.disconnected).toBe(true);
    container.remove();
  });

  it("pins the bar when the title scrolls away and hides it when it is back", async () => {
    await mount(<Example />);
    expect(bar().hasAttribute("data-pinned")).toBe(false);
    expect(bar().hasAttribute("inert")).toBe(true);

    await titleAt("above");
    expect(bar().hasAttribute("data-pinned")).toBe(true);
    expect(bar().hasAttribute("inert")).toBe(false);
    expect(buttons(bar(), "Add source")).toHaveLength(1);
    expect(bar().querySelector("h1, h2")).toBeNull();

    await titleAt("in-view");
    expect(bar().hasAttribute("data-pinned")).toBe(false);
    expect(bar().hasAttribute("inert")).toBe(true);
  });

  it("keeps one primary action reachable at a time", async () => {
    await mount(<Example />);
    const original = buttons(header(), "Add source")[0]!;
    const isInert = (el: Element) => el.closest("[inert]") !== null;
    expect(isInert(original)).toBe(false);
    expect(isInert(buttons(bar(), "Add source")[0]!)).toBe(true);

    await titleAt("above");
    expect(isInert(original)).toBe(true);
    expect(isInert(buttons(bar(), "Add source")[0]!)).toBe(false);
    // The title and the other actions stay where they are.
    expect(isInert(header().querySelector("h1")!)).toBe(false);
  });

  it("keeps the header's primary action live while it is in view under a scrolled-away title", async () => {
    // The actions wrapped under the title: the title leaves first.
    await mount(<Example />);
    const original = buttons(header(), "Add source")[0]!;
    const isInert = (el: Element) => el.closest("[inert]") !== null;
    await titleAt("above", "title");
    expect(bar().hasAttribute("data-pinned")).toBe(false);
    expect(isInert(original)).toBe(false);
    await titleAt("above", "primary");
    expect(bar().hasAttribute("data-pinned")).toBe(true);
    expect(isInert(original)).toBe(true);
    // Back in view, it is the one to use again, the title still away.
    await titleAt("in-view", "primary");
    expect(bar().hasAttribute("data-pinned")).toBe(false);
    expect(isInert(original)).toBe(false);
  });

  it("hands the focus to the visible copy of the primary action", async () => {
    await mount(<Example />);
    buttons(header(), "Add source")[0]!.focus();
    await titleAt("above");
    expect(document.activeElement).toBe(buttons(bar(), "Add source")[0]);
    await titleAt("in-view");
    expect(document.activeElement).toBe(buttons(header(), "Add source")[0]);
  });

  it("lists the secondary actions in the overflow menu, where they run", async () => {
    const onExport = vi.fn();
    await mount(<Example onExport={onExport} />);
    const more = document.querySelector<HTMLElement>(
      '[aria-label="More actions"]',
    )!;
    await click(more);
    const items = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    expect(items.map((item) => item.textContent)).toEqual([
      "Sync all",
      "Export",
    ]);
    await click(items[1]!);
    expect(onExport).toHaveBeenCalledTimes(1);
  });

  it("works without IntersectionObserver: the bar just stays hidden", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    await mount(<Example />);
    expect(bar().hasAttribute("data-pinned")).toBe(false);
    expect(document.querySelectorAll("h1")).toHaveLength(1);
  });
});

function Detail({ onArchive = () => {} }: { onArchive?: () => void }) {
  return (
    <Page>
      <PageHeader
        icon={<span data-testid="mark">ST</span>}
        title="Stripe production"
        status={<span data-testid="status">Healthy</span>}
        description="Revenue · last sync 2 min ago"
        actions={[
          { label: "Sync now", icon: "refresh", "data-testid": "sync" },
        ]}
        menuActions={[
          {
            label: "Open the guide",
            icon: "external-link",
            render: <a href="/docs/stripe" />,
            "data-testid": "guide",
          },
          {
            label: "Archive",
            icon: "folder",
            onClick: onArchive,
            disabled: true,
            disabledReason: "Only owners can archive",
          },
        ]}
        moreLabel="More actions"
        primaryAction={<button type="button">Edit</button>}
      />
    </Page>
  );
}

/** The overflow menu buttons; `scope` "wide" or "phone" by their wrapper. */
const moreButtons = () => [
  ...document.querySelectorAll<HTMLElement>('[aria-label="More actions"]'),
];
const shownFrom = (element: Element) =>
  element.closest("[data-more]")?.getAttribute("data-more");

describe("PageHeader with an icon, a status and menu actions", () => {
  it("puts the icon before the title and the status after it, one h1", () => {
    const html = renderToStaticMarkup(<Detail />);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    const icon = html.indexOf('data-testid="mark"');
    const title = html.indexOf("<h1");
    const status = html.indexOf('data-testid="status"');
    expect(icon).toBeGreaterThan(-1);
    expect(icon).toBeLessThan(title);
    expect(status).toBeGreaterThan(title);
    expect(html).toMatch(/<h1[^>]*>Stripe production<\/h1>/);
  });

  it("renders a more button at desktop width that holds only the menu actions", async () => {
    await mount(<Detail />);
    const wide = moreButtons().find((b) => shownFrom(b) === "wide")!;
    expect(wide).toBeDefined();
    // Shown from the phone breakpoint up, hidden below it.
    expect(wide.closest("[data-more]")!.className).toContain(
      "max-phone:hidden",
    );
    await click(wide);
    const items = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    expect(items.map((item) => item.textContent)).toEqual([
      "Open the guide",
      "Archive",
    ]);
    // The link action is a link in the menu.
    expect(items[0]!.tagName).toBe("A");
    expect(items[0]!.getAttribute("href")).toBe("/docs/stripe");
    expect(document.querySelectorAll("h1")).toHaveLength(1);
  });

  it("on phones, the actions join the menu actions in one menu", async () => {
    await mount(<Detail />);
    const phone = moreButtons().find((b) => shownFrom(b) === "phone")!;
    expect(phone.closest("[data-more]")!.className).toContain("phone:hidden");
    await click(phone);
    expect(
      [...document.querySelectorAll('[role="menuitem"]')].map(
        (item) => item.textContent,
      ),
    ).toEqual(["Sync now", "Open the guide", "Archive"]);
  });

  it("keeps a disabled menu action with its reason and does not run it", async () => {
    const onArchive = vi.fn();
    await mount(<Detail onArchive={onArchive} />);
    await click(moreButtons().find((b) => shownFrom(b) === "wide")!);
    const archive = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ].find((item) => item.textContent === "Archive")!;
    await expectDisabledWithReason(archive, "Only owners can archive");
    await click(archive);
    expect(onArchive).not.toHaveBeenCalled();
  });

  it("renders a link action as a link in the row", () => {
    const html = renderToStaticMarkup(
      <PageHeader
        title="Sources"
        actions={[
          {
            label: "Open the guide",
            icon: "external-link",
            render: <a href="/docs" />,
          },
        ]}
        moreLabel="More actions"
      />,
    );
    expect(html).toMatch(
      /<a [^>]*href="\/docs"[^>]*data-variant="secondary"|<a [^>]*data-variant="secondary"[^>]*href="\/docs"/,
    );
  });

  it("a danger action is a danger button in the row and a danger item in the menu", async () => {
    const html = renderToStaticMarkup(
      <PageHeader
        title="Sales"
        actions={[{ label: "Delete", tone: "danger" }]}
        moreLabel="More actions"
      />,
    );
    expect(html).toMatch(/<button[^>]*data-variant="danger"[^>]*>.*Delete/);
    await mount(
      <PageHeader
        title="Sales"
        menuActions={[{ label: "Delete", icon: "trash", tone: "danger" }]}
        moreLabel="More actions"
      />,
    );
    await click(moreButtons().find((b) => shownFrom(b) === "wide")!);
    const item = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ].find((menuItem) => menuItem.textContent === "Delete")!;
    expect(item.dataset.tone).toBe("danger");
  });

  it("without menu actions keeps one overflow button, for phones only", () => {
    const html = renderToStaticMarkup(<Example />);
    expect(html.match(/aria-label="More actions"/g)).toHaveLength(1);
  });
});

describe("PageHeader's actions", () => {
  it("takes a list of actions as data, leaving out false, null and undefined", () => {
    const canMove = false;
    const html = renderToStaticMarkup(
      <PageHeader
        title="Sources"
        actions={[{ label: "Sync all" }, canMove && { label: "Move" }, null]}
        menuActions={[undefined, { label: "Export" }]}
        moreLabel="More actions"
      />,
    );
    expect(html).toContain("Sync all");
    expect(html).not.toContain("Move");
    // The menu action is there: the wide overflow button exists too.
    expect(html.match(/aria-label="More actions"/g)).toHaveLength(2);
  });

  it("an empty list is no actions: no overflow button", () => {
    const html = renderToStaticMarkup(
      <PageHeader
        title="Sources"
        actions={[false]}
        menuActions={[]}
        moreLabel="More actions"
      />,
    );
    expect(html).not.toContain("More actions");
    expect(html).not.toContain('data-slot="page-actions"');
  });

  it("refuses anything but actions as data at compile time", () => {
    // Each assignment is a type error (checked by `pnpm typecheck`): an
    // element and text are no PageActionProps.
    // @ts-expect-error an element is not an action
    const element: PageActions = <b />;
    // @ts-expect-error text is not an action
    const text: PageActions = "Archive";
    // @ts-expect-error an element in the list is not an action
    const inList: PageActions = [<b key="x" />];
    const refused = [element, text, inList];
    expect(refused).toHaveLength(3);
  });
});

describe("PageHeader's actions across the server/client boundary", () => {
  it("renders actions a Server Component built, a link action's element arriving as a lazy client reference", async () => {
    // Next sends a client component that is an element's type (next/link's
    // Link) as a lazy reference: on the client the type is a lazy wrapper.
    // The actions themselves are plain data, so nothing inspects types.
    const LazyLink = lazy(async () => ({
      default: (props: { href: string; children?: React.ReactNode }) => (
        <a {...props} />
      ),
    }));
    await mount(
      <PageHeader
        title="Sources"
        actions={[{ label: "Sync all", icon: "refresh" }]}
        menuActions={[
          {
            label: "Open the guide",
            icon: "external-link",
            render: <LazyLink href="/docs" />,
          },
        ]}
        moreLabel="More actions"
      />,
    );
    expect(buttons(header(), "Sync all")).toHaveLength(1);
    // The lazy link really renders: in the open menu, as a link item.
    await click(moreButtons().find((b) => shownFrom(b) === "wide")!);
    await waitFor(() => document.querySelector('[role="menu"]') !== null);
    const item = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ].find((menuItem) => menuItem.textContent === "Open the guide")!;
    expect(item.tagName).toBe("A");
    expect(item.getAttribute("href")).toBe("/docs");
  });

  it("a lazy client link as a row action renders as a link-styled button", async () => {
    const LazyLink = lazy(async () => ({
      default: (props: { href: string; children?: React.ReactNode }) => (
        <a {...props} />
      ),
    }));
    await mount(
      <PageHeader
        title="Sources"
        actions={[
          {
            label: "Open the guide",
            icon: "external-link",
            render: <LazyLink href="/docs" />,
          },
        ]}
        moreLabel="More actions"
      />,
    );
    const link = header().querySelector<HTMLAnchorElement>(
      '[data-slot="page-actions"] a[href="/docs"]',
    )!;
    expect(link.textContent).toBe("Open the guide");
    expect(link.dataset.slot).toBe("button");
    expect(link.dataset.variant).toBe("secondary");
  });

  it("a conditional action that appears or goes away leaves the focus on the button after it", async () => {
    const list = (middle: boolean) => [
      { label: "Sync all" },
      middle && { label: "Export" },
      { label: "History", "data-testid": "history" },
    ];
    const view = (middle: boolean) => (
      <PageHeader
        title="Sources"
        actions={list(middle)}
        moreLabel="More actions"
      />
    );
    const { rerender } = await mount(view(true));
    const history = () =>
      header().querySelector<HTMLElement>(
        '[data-slot="page-actions"] [data-testid="history"]',
      )!;
    const before = history();
    await act(async () => before.focus());
    await rerender(view(false));
    expect(history()).toBe(before);
    expect(document.activeElement).toBe(before);
    await rerender(view(true));
    expect(history()).toBe(before);
    expect(document.activeElement).toBe(before);
  });

  it("survives the trip as data: the same actions after a JSON round trip render the same", () => {
    const actions = [
      { label: "Sync all", icon: "refresh" as const, "data-testid": "sync" },
      { label: "Delete", tone: "danger" as const, disabled: true },
    ];
    const render = (list: typeof actions) =>
      renderToStaticMarkup(
        <PageHeader title="Sources" actions={list} moreLabel="More actions" />,
      ).replace(/ id="[^"]*"|aria-describedby="[^"]*"/g, "");
    expect(render(JSON.parse(JSON.stringify(actions)))).toBe(render(actions));
  });
});
