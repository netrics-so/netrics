// @vitest-environment jsdom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

import { Spinner } from "./spinner";

afterEach(cleanup);

describe("Spinner", () => {
  it("is a status with its label", async () => {
    const { container } = await mount(<Spinner label="Loading sources" />);
    const status = container.querySelector('[role="status"]')!;
    expect(status.getAttribute("data-slot")).toBe("spinner");
    expect(status.textContent).toBe("Loading sources");
    expect(status.innerHTML).toMatch(
      /aria-hidden="true"[^>]*data-slot="spinner-mark"/,
    );
  });

  it("is announced when present at the first render: its words come after the region", async () => {
    // The server's markup (and the first render): the status, still silent.
    const html = renderToStaticMarkup(<Spinner label="Loading sources" />);
    expect(html).toMatch(/^<span[^>]*role="status"/);
    expect(html).not.toContain("Loading sources");
    // On the client the words are added to the region that is already
    // there, which is a change a screen reader announces.
    const added: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (
            node.parentElement?.closest('[role="status"]') &&
            node.textContent
          )
            added.push(node.textContent);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await mount(<Spinner label="Loading sources" />);
    await act(async () => {});
    observer.disconnect();
    expect(added).toEqual(["Loading sources"]);
  });
});
