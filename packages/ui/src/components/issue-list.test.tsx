// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { act, useEffect, useState } from "react";

import { cleanup, mount, press, settle } from "../test/dom";

import { IssueList, REVEAL_FRAMES, type IssueListItem } from "./issue-list";
import { RadioGroup } from "./radio-group";

afterEach(cleanup);

const ITEMS = [
  { id: "name", label: "Enter a name.", target: "name" },
  { id: "url", label: "The base URL starts with https://.", target: "url" },
  { id: "loose", label: "Something without a field." },
];

describe("IssueList", () => {
  it("is a group named by its title, one item per issue", async () => {
    await mount(<IssueList title="Before you continue" items={ITEMS} />);
    const group = document.querySelector('[role="group"]')!;
    const title = document.getElementById(
      group.getAttribute("aria-labelledby")!,
    );
    expect(title?.textContent).toBe("Before you continue");
    expect(group.querySelectorAll("li")).toHaveLength(3);
    // An item without a field is text, the others are links to theirs.
    const links = [...group.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#name", "#url"]);
    expect(group.querySelectorAll("li")[2]!.querySelector("a")).toBeNull();
  });

  it("an item's action is a button under its words, named apart from the same action of another item", async () => {
    const done: string[] = [];
    await mount(
      <IssueList
        title="Before you continue"
        items={[
          { id: "name", label: "Enter a name.", target: "name" },
          {
            id: "a",
            label: "Column of “Sales” is not finished.",
            action: {
              label: "Discard this text",
              name: "Discard this text: Column of “Sales”",
              onClick: () => done.push("a"),
            },
          },
          {
            id: "b",
            label: "Row of “Sales” is not finished.",
            action: {
              label: "Discard this text",
              name: "Discard this text: Row of “Sales”",
              onClick: () => done.push("b"),
            },
          },
        ]}
      />,
    );
    // One list: one group, three items.
    expect(document.querySelectorAll('[role="group"]')).toHaveLength(1);
    const items = document.querySelectorAll("li");
    expect(items).toHaveLength(3);
    const buttons = [...document.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Discard this text",
      "Discard this text",
    ]);
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Discard this text: Column of “Sales”",
      "Discard this text: Row of “Sales”",
    ]);
    expect(items[1]!.querySelector("a")).toBeNull();
    await act(async () => buttons[1]!.click());
    expect(done).toEqual(["b"]);
  });

  it("an item has a target or an action, never both (the type refuses it)", () => {
    const both = {
      id: "x",
      label: "Column of “Sales” is not finished.",
      target: "column",
      action: { label: "Discard this text", onClick: () => {} },
    };
    // @ts-expect-error: an action stands where the link would be (Task 22).
    const item: IssueListItem = both;
    expect(item.target).toBe("column");
  });

  it("renders nothing while no item is open", async () => {
    const { container } = await mount(
      <IssueList title="Before you continue" items={[]} />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("moves the focus to the item's field without touching the URL", async () => {
    await mount(
      <>
        <input id="name" aria-label="Name" />
        <input id="url" aria-label="Base URL" />
        <IssueList title="Before you continue" items={ITEMS} />
      </>,
    );
    const before = window.location.href;
    const link = [...document.querySelectorAll("a")][1]!;
    await act(async () => link.click());
    expect(document.activeElement?.id).toBe("url");
    expect(window.location.href).toBe(before);
  });

  it("never navigates on a plain click, also when the field is gone", async () => {
    const revealed: string[] = [];
    await mount(
      <IssueList
        title="Before you continue"
        items={[{ id: "x", label: "Gone.", target: "missing" }]}
        onReveal={(target) => revealed.push(target)}
      />,
    );
    const link = document.querySelector("a")!;
    let prevented: boolean | null = null;
    // After React's handler (the root's): what it left to the browser.
    const seen = (event: Event) => {
      prevented = event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener("click", seen);
    await act(async () => link.click());
    document.removeEventListener("click", seen);
    expect(prevented).toBe(true);
    expect(revealed).toEqual(["missing"]);
  });

  it("moves the focus into a target that cannot take it itself: a radio group's chosen, else first, radio", async () => {
    const options = [
      { value: "template", label: "Use the template’s version" },
      { value: "customer", label: "Keep mine" },
    ];
    await mount(
      <>
        <RadioGroup id="open" label="Measure Downloads" options={options} />
        <RadioGroup
          id="chosen"
          label="Widget Ratings"
          options={options}
          defaultValue="customer"
        />
        <IssueList
          title="Before you continue"
          items={[
            { id: "open", label: "Decide on Downloads.", target: "open" },
            { id: "chosen", label: "Decide on Ratings.", target: "chosen" },
          ]}
        />
      </>,
    );
    const [first, second] = [...document.querySelectorAll("a")];
    await act(async () => first!.click());
    await settle(30);
    const focused = document.activeElement!;
    expect(focused.getAttribute("role")).toBe("radio");
    expect(focused.closest('[role="radiogroup"]')?.id).toBe("open");
    expect(
      focused.textContent + (focused.parentElement?.textContent ?? ""),
    ).toContain("Use the template’s version");
    await act(async () => second!.click());
    await settle(30);
    expect(document.activeElement?.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement?.closest('[role="radiogroup"]')?.id).toBe(
      "chosen",
    );
  });

  it("lets the caller reveal a hidden field, then focuses it", async () => {
    function Collapsed() {
      const [open, setOpen] = useState(false);
      return (
        <>
          {open ? <input id="later" aria-label="Later" /> : null}
          <IssueList
            title="Before you continue"
            items={[{ id: "later", label: "Fill it.", target: "later" }]}
            onReveal={() => setOpen(true)}
          />
        </>
      );
    }
    await mount(<Collapsed />);
    await act(async () => document.querySelector("a")!.click());
    await settle(30);
    expect(document.activeElement?.id).toBe("later");
  });

  it("works from the keyboard: Tab reaches each link, Enter follows it, Space does nothing of its own", async () => {
    await mount(
      <>
        <input id="name" aria-label="Name" />
        <input id="url" aria-label="Base URL" />
        <IssueList title="Before you continue" items={ITEMS} />
      </>,
    );
    const links = [...document.querySelectorAll("a")];
    // Plain links with an href: in the tab order, no tabindex of their own.
    for (const link of links) {
      expect(link.getAttribute("href")).toMatch(/^#/);
      expect(link.tabIndex).toBe(0);
      expect(link.getAttribute("role")).toBeNull();
    }
    const before = window.location.href;
    links[1]!.focus();
    // Space on a link is the page's scroll, not an activation: the list
    // adds no key handler, so the focus stays on the link.
    const space = await press(" ");
    expect(space.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(links[1]);
    // Enter on a link is the browser's click (detail 0, no pointer):
    // jsdom does not make it, so dispatch the click Enter makes.
    await press("Enter");
    await act(async () =>
      links[1]!.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }),
      ),
    );
    expect(document.activeElement?.id).toBe("url");
    expect(window.location.href).toBe(before);
  });

  it("focuses a field that shows a few frames after the reveal", async () => {
    function Slow() {
      const [frames, setFrames] = useState<number | null>(null);
      // The field shows three renders and about 60 ms after the reveal
      // (a transition): later than the next frame.
      useEffect(() => {
        if (frames === null || frames >= 3) return;
        const id = setTimeout(() => setFrames(frames + 1), 20);
        return () => clearTimeout(id);
      }, [frames]);
      return (
        <>
          {frames !== null && frames >= 3 ? (
            <input id="slow" aria-label="Slow" />
          ) : null}
          <IssueList
            title="Before you continue"
            items={[{ id: "slow", label: "Fill it.", target: "slow" }]}
            onReveal={() => setFrames(0)}
          />
        </>
      );
    }
    await mount(<Slow />);
    await act(async () => document.querySelector("a")!.click());
    // Each settle is one act: React commits the step it queued.
    for (let step = 0; step < 6; step += 1) await settle(40);
    expect(document.getElementById("slow")).not.toBeNull();
    expect(document.activeElement?.id).toBe("slow");
  });

  it("gives up after a bounded wait when the field never shows", async () => {
    // Each try looks the field up once: the first at the click, then
    // one per frame, REVEAL_FRAMES of them.
    let looks = 0;
    const real = document.getElementById.bind(document);
    document.getElementById = (id: string) => {
      if (id === "never") looks += 1;
      return real(id);
    };
    try {
      await mount(
        <IssueList
          title="Before you continue"
          items={[{ id: "x", label: "Gone.", target: "never" }]}
        />,
      );
      await act(async () => document.querySelector("a")!.click());
      await settle(REVEAL_FRAMES * 40);
      expect(looks).toBe(REVEAL_FRAMES + 1);
    } finally {
      document.getElementById = real;
    }
  });

  it.each(["shiftKey", "metaKey", "ctrlKey", "altKey"] as const)(
    "leaves a click with %s to the browser",
    async (modifier) => {
      const revealed: string[] = [];
      await mount(
        <>
          <input id="name" aria-label="Name" />
          <IssueList
            title="Before you continue"
            items={[ITEMS[0]!]}
            onReveal={(target) => revealed.push(target)}
          />
        </>,
      );
      let prevented: boolean | null = null;
      const seen = (event: Event) => {
        prevented = event.defaultPrevented;
        event.preventDefault();
      };
      document.addEventListener("click", seen);
      await act(async () =>
        document.querySelector("a")!.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            [modifier]: true,
          }),
        ),
      );
      document.removeEventListener("click", seen);
      expect(prevented).toBe(false);
      expect(revealed).toEqual([]);
    },
  );
});
