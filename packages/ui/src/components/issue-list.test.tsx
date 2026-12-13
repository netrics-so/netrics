// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { act, useState } from "react";

import { cleanup, mount, settle } from "../test/dom";

import { IssueList } from "./issue-list";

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
