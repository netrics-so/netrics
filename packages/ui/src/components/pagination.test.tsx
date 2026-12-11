// @vitest-environment jsdom
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount } from "../test/dom";

import { Pagination, type PaginationProps, pageEntries } from "./pagination";

function render(
  props: Partial<PaginationProps> & { page: number; pageCount: number },
) {
  const html = renderToStaticMarkup(
    <Pagination
      label="Pages"
      rangeText="1–25 of 212"
      previousLabel="Previous page"
      nextLabel="Next page"
      pageLabel={(page) => `Page ${page}`}
      link={(page, props) => <a href={`?page=${page}`} {...props} />}
      {...props}
    />,
  );
  const container = document.createElement("div");
  container.innerHTML = html;
  return container;
}

/** The page list as text: numbers and gaps. */
const entries = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-slot="pagination-page"]')]
    .map((entry) => entry.textContent)
    .join(" ");

const control = (container: HTMLElement, label: string) =>
  container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;

describe("Pagination", () => {
  it("page 3 of 20 renders 1 2 3 4 5 … 20", () => {
    // Seven entries at most, and never a gap that hides a single page:
    // "1 … 2" would hide nothing.
    expect(entries(render({ page: 3, pageCount: 20 }))).toBe("1 2 3 4 5 … 20");
  });

  it("page 10 of 20 renders 1 … 9 10 11 … 20", () => {
    const container = render({ page: 10, pageCount: 20 });
    expect(entries(container)).toBe("1 … 9 10 11 … 20");
    const current = container.querySelector('[aria-current="page"]')!;
    expect(current.textContent).toBe("10");
    expect(current.getAttribute("aria-label")).toBe("Page 10");
    expect(current.getAttribute("href")).toBe("?page=10");
    expect(control(container, "Previous page").getAttribute("href")).toBe(
      "?page=9",
    );
    expect(control(container, "Next page").getAttribute("href")).toBe(
      "?page=11",
    );
  });

  it("page 18 of 20 renders 1 … 16 17 18 19 20", () => {
    expect(entries(render({ page: 18, pageCount: 20 }))).toBe(
      "1 … 16 17 18 19 20",
    );
  });

  it("seven pages or fewer render every page", () => {
    expect(entries(render({ page: 4, pageCount: 7 }))).toBe("1 2 3 4 5 6 7");
    expect(pageEntries(1, 2)).toEqual([1, 2]);
  });

  it("page past the end is shown as the last page", () => {
    const container = render({ page: 99, pageCount: 4 });
    expect(container.querySelector('[aria-current="page"]')!.textContent).toBe(
      "4",
    );
    const next = control(container, "Next page");
    expect(next.getAttribute("aria-disabled")).toBe("true");
    // Made by the caller's link, so it stays the same element (#1110).
    expect(next.getAttribute("href")).toBe("?page=4");
    expect(control(container, "Previous page").getAttribute("href")).toBe(
      "?page=3",
    );
  });

  it("page 0 and -1 are shown as page 1", () => {
    for (const page of [0, -1, Number.NaN]) {
      const container = render({ page, pageCount: 4 });
      expect(
        container.querySelector('[aria-current="page"]')!.textContent,
      ).toBe("1");
    }
  });

  it("one page renders the range text and no links", () => {
    for (const pageCount of [1, 0]) {
      const container = render({ page: 1, pageCount, rangeText: "3 of 3" });
      expect(container.textContent).toContain("3 of 3");
      expect(container.querySelectorAll("a")).toHaveLength(0);
    }
  });

  it("previous is aria-disabled on page 1", () => {
    const container = render({ page: 1, pageCount: 4 });
    const previous = control(container, "Previous page");
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    expect(previous.tagName).toBe("A");
    // In the tab order: a keyboard user who reached it keeps it (#1110).
    expect(previous.getAttribute("tabindex")).not.toBe("-1");
    expect(control(container, "Next page").getAttribute("href")).toBe(
      "?page=2",
    );
  });

  it("is a navigation landmark named by its label, with native attributes", () => {
    const container = render({
      page: 1,
      pageCount: 4,
      "data-testid": "pages",
      "aria-describedby": "note",
    } as Partial<PaginationProps> & { page: number; pageCount: number });
    const nav = container.querySelector("nav")!;
    expect(nav.getAttribute("aria-label")).toBe("Pages");
    expect(nav.getAttribute("data-slot")).toBe("pagination");
    expect(nav.getAttribute("data-testid")).toBe("pages");
    expect(nav.getAttribute("aria-describedby")).toBe("note");
  });

  it("the page list keeps its list role without bullets (Safari)", () => {
    const list = render({ page: 2, pageCount: 4 }).querySelector("ul")!;
    expect(list.getAttribute("role")).toBe("list");
  });

  describe("keyboard focus at the first and last page (#1110)", () => {
    afterEach(cleanup);

    /** Client-side paging: the caller's link changes the page in place. */
    function Paged({ onFollow }: { onFollow: (page: number) => void }) {
      const [page, setPage] = useState(3);
      return (
        <Pagination
          label="Pages"
          page={page}
          pageCount={4}
          rangeText={`Page ${page} of 4`}
          previousLabel="Previous page"
          nextLabel="Next page"
          pageLabel={(target) => `Page ${target}`}
          link={(target, props) => (
            <a
              href={`?page=${target}`}
              {...props}
              onClick={(event) => {
                event.preventDefault();
                onFollow(target);
                setPage(target);
              }}
            />
          )}
        />
      );
    }

    const step = (name: string) =>
      document.querySelector<HTMLElement>(`[aria-label="${name}"]`)!;

    it("next keeps the focus when it reaches the last page, as an aria-disabled link that does nothing", async () => {
      const onFollow = vi.fn();
      await mount(<Paged onFollow={onFollow} />);
      const next = step("Next page");
      next.focus();
      await click(next);
      expect(onFollow).toHaveBeenLastCalledWith(4);
      // The same element, still focused, now disabled.
      expect(step("Next page")).toBe(next);
      expect(document.activeElement).toBe(next);
      expect(next.getAttribute("aria-disabled")).toBe("true");
      // Activating it again goes nowhere.
      await click(next);
      expect(onFollow).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(next);
    });

    it("previous keeps the focus when it reaches the first page", async () => {
      const onFollow = vi.fn();
      await mount(<Paged onFollow={onFollow} />);
      const previous = step("Previous page");
      previous.focus();
      await click(previous);
      await click(previous);
      expect(onFollow.mock.calls).toEqual([[2], [1]]);
      expect(step("Previous page")).toBe(previous);
      expect(document.activeElement).toBe(previous);
      expect(previous.getAttribute("aria-disabled")).toBe("true");
      await click(previous);
      expect(onFollow).toHaveBeenCalledTimes(2);
      // Back in use once the page moves on.
      await click(step("Next page"));
      expect(previous.hasAttribute("aria-disabled")).toBe(false);
    });
  });
});
