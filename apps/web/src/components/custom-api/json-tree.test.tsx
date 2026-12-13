// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { act } from "react";

import {
  leafParts,
  initiallyExpanded,
  JsonTree,
  pickOf,
  treeItems,
  treeKey,
} from "./json-tree";
import { mountI18n } from "@/lib/i18n/test-render";
import { allByRole, byRole, queryByRole } from "@/test/roles";

// The response tree of the builder (#807), found by role (plan Task 23).

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
});

/** The tree's row of `path`. */
const item = (path: string) => {
  const found = allByRole("treeitem").find((row) => row.dataset.path === path);
  if (!found) throw new Error(`no treeitem ${path}`);
  return found;
};

const BODY = {
  data: [
    { date: "2026-11-01", orders: 1, revenue: { amount: "12.50" } },
    { date: "2026-11-02", orders: 2, revenue: { amount: "13.00" } },
  ],
  meta: { next: "p2", deep: { deeper: { deepest: 1 } } },
};

const render = async (props: Partial<Parameters<typeof JsonTree>[0]> = {}) => {
  mounted = await mountI18n(
    <JsonTree
      value={BODY}
      recordPath={null}
      suggestedPath="data"
      fieldPaths={new Set()}
      mode="records"
      {...props}
    />,
  );
};

describe("JSON tree", () => {
  it("separates the server's string cut from the value", () => {
    expect(leafParts("abc… (5000 characters)")).toEqual({
      text: '"abc"',
      cut: "… (5000 characters)",
    });
    expect(leafParts("plain")).toEqual({ text: '"plain"', cut: null });
    expect(leafParts(12)).toEqual({ text: "12", cut: null });
  });

  it("picks the record array by click and by keyboard", async () => {
    await render();
    // The suggested list is highlighted and has the button.
    expect(item("data").getAttribute("aria-selected")).toBe("true");
    expect(byRole("button", "Use as records", item("data"))).toBeTruthy();
    expect(allByRole("button", "Use as records")).toHaveLength(1);
    expect(queryByRole("button", "Use as records", item("meta"))).toBeNull();
    expect(byRole("tree", "Response")).toBeTruthy();
    const data = treeItems(BODY, initiallyExpanded(BODY)).find(
      (item) => item.path === "data",
    )!;
    // Space picks, Enter toggles, arrows move.
    expect(treeKey(" ", data)).toBe("pick");
    expect(pickOf(data, "records")).toBe("records");
    // Open with its first item only: Enter shows the rest (keyboard reach).
    expect(treeKey("Enter", data)).toBe("more");
    const all = treeItems(
      BODY,
      initiallyExpanded(BODY),
      new Set(["data"]),
    ).find((item) => item.path === "data")!;
    expect(treeKey("Enter", all)).toBe("toggle");
    expect(treeKey("ArrowDown", data)).toBe("next");
    expect(treeKey("ArrowLeft", data)).toBe("collapse");
    const meta = treeItems(BODY, initiallyExpanded(BODY)).find(
      (item) => item.path === "meta",
    )!;
    expect(pickOf(meta, "records")).toBeNull();
    await mounted?.unmount();
    mounted = await mountI18n(
      <JsonTree
        value={BODY}
        recordPath="data"
        fieldPaths={new Set()}
        mode="records"
      />,
      "de",
    );
    expect(
      byRole("button", "Als Einträge verwenden", item("data")),
    ).toBeTruthy();
  });

  it("ticks and unticks a field", async () => {
    const record = BODY.data[0]!;
    mounted = await mountI18n(
      <JsonTree
        value={record}
        recordPath="data"
        fieldPaths={new Set(["orders"])}
        mode="fields"
      />,
    );
    expect(byRole("checkbox", "orders").getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(byRole("checkbox", "date").getAttribute("aria-checked")).toBe(
      "false",
    );
    const leaf = treeItems(record, initiallyExpanded(record)).find(
      (item) => item.path === "revenue.amount",
    )!;
    expect(pickOf(leaf, "fields")).toBe("field");
    expect(treeKey(" ", leaf)).toBe("pick");
  });

  it("collapses deep levels", () => {
    const items = treeItems(BODY, initiallyExpanded(BODY));
    const paths = items.map((item) => item.path);
    // Root and first level open; the second level is listed, collapsed.
    expect(paths).toContain("meta.deep");
    expect(items.find((i) => i.path === "meta.deep")!.expanded).toBe(false);
    expect(paths).not.toContain("meta.deep.deeper");
    // Arrays show their first item only until all are asked for.
    expect(paths).toContain("data[0]");
    expect(paths).not.toContain("data[1]");
    expect(items.find((i) => i.path === "data")!.hiddenItems).toBe(1);
    const all = treeItems(BODY, initiallyExpanded(BODY), new Set(["data"]));
    expect(all.map((i) => i.path)).toContain("data[1]");
  });

  it("renders truncation markers", async () => {
    const cut = {
      items: [{ a: 1 }, "… 48 more"],
      wide: { a: 1, "…": "120 more keys" },
      text: "abc… (5000 characters)",
    };
    const items = treeItems(
      cut,
      new Set(["", "items", "wide"]),
      new Set(["items"]),
    );
    expect(
      items.filter((i) => i.kind === "marker").map((i) => i.value),
    ).toEqual(["… 48 more", "… 120 more keys"]);
    mounted = await mountI18n(
      <JsonTree
        value={cut}
        recordPath={null}
        fieldPaths={new Set()}
        mode="records"
      />,
    );
    const marker = (row: HTMLElement) =>
      row.querySelector('[data-slot="json-tree-marker"]')?.textContent?.trim();
    // The rows the server cut are markers, in the tree's order.
    expect(
      allByRole("treeitem")
        .filter((row) => row.dataset.kind === "marker")
        .map(marker),
    ).toEqual(["… 48 more", "… 120 more keys"]);
    // A cut string shows its cut as a marker, not as data.
    const text = item("text").querySelector('[data-slot="json-tree-value"]')!;
    expect(text.firstChild?.textContent).toBe('"abc"');
    expect(marker(item("text"))).toBe("… (5000 characters)");
    // A list of objects with a marker is still a record list.
    expect(byRole("button", "Use as records", item("items"))).toBeTruthy();
  });
  it("works by the keyboard on the rendered tree (plan Task 23)", async () => {
    const picked: string[] = [];
    mounted = await mountI18n(
      <JsonTree
        value={BODY}
        recordPath={null}
        suggestedPath="data"
        fieldPaths={new Set()}
        mode="records"
        onPickRecords={(path) => picked.push(path)}
      />,
    );
    const key = async (name: string) => {
      const target = document.activeElement as HTMLElement;
      await act(async () => {
        target.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: name,
            bubbles: true,
            cancelable: true,
          }),
        );
      });
    };
    // One tab stop: the first row; the others are -1 (roving).
    const rows = allByRole("treeitem");
    expect(rows.filter((row) => row.tabIndex === 0)).toHaveLength(1);
    await act(async () => item("").focus());
    await key("ArrowDown");
    expect(document.activeElement).toBe(item("data"));
    expect(item("data").tabIndex).toBe(0);
    // Enter on a list showing its first item only shows the rest.
    expect(
      allByRole("treeitem").some((r) => r.dataset.path === "data[1]"),
    ).toBe(false);
    await key("Enter");
    expect(
      allByRole("treeitem").some((r) => r.dataset.path === "data[1]"),
    ).toBe(true);
    // Space picks the list as the records.
    await key(" ");
    expect(picked).toEqual(["data"]);
    // ArrowLeft collapses an open branch, ArrowRight opens it again.
    await key("ArrowLeft");
    expect(item("data").getAttribute("aria-expanded")).toBe("false");
    await key("ArrowRight");
    expect(item("data").getAttribute("aria-expanded")).toBe("true");
    // ArrowUp moves back; a collapsed deep branch opens with ArrowRight.
    await key("ArrowUp");
    expect(document.activeElement).toBe(item(""));
    await act(async () => item("meta.deep").focus());
    expect(item("meta.deep").getAttribute("aria-expanded")).toBe("false");
    await key("ArrowRight");
    expect(item("meta.deep").getAttribute("aria-expanded")).toBe("true");
    // The tree has no Home, End or type-ahead: they do nothing of its own.
    for (const other of ["Home", "End", "m"]) {
      const before = document.activeElement;
      await key(other);
      expect(document.activeElement).toBe(before);
    }
  });
});
