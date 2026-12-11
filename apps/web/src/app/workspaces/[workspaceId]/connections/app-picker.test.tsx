// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type { DiscoveredResource } from "@netrics/contracts";

import { AppPicker } from "./app-picker";
import { mountI18n } from "@/lib/i18n/test-render";
import {
  accessibleName,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

// The list of apps or projects a connection collects (#782, #854), with
// the sizes of Review Focus 2: none, and 500.

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const many: DiscoveredResource[] = Array.from({ length: 500 }, (_, index) => ({
  id: `prj_${String(index).padStart(3, "0")}`,
  name: `site-${String(index).padStart(3, "0")}`,
  kind: "project",
}));

function Picker({ resources }: { resources: DiscoveredResource[] }) {
  const [value, setValue] = useState<string[] | null>([]);
  return (
    <AppPicker
      texts="connections.projects"
      resources={resources}
      value={value}
      onChange={setValue}
    />
  );
}

async function search(text: string) {
  const field = byRole("searchbox", "Search projects by name or ID");
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const rows = () => {
  const list = queryByRole("list", "Projects found");
  return list ? allByRole("checkbox", undefined, list) : [];
};

describe("AppPicker", () => {
  it("names the list apart from the choice of mode", async () => {
    ({ unmount } = await mountI18n(<Picker resources={many} />));
    byRole("radiogroup", "Projects to sync");
    byRole("list", "Projects found");
    expect(allByRole("list", "Projects to sync")).toHaveLength(0);
  });

  it("a picker with 500 options renders and filters", async () => {
    ({ unmount } = await mountI18n(<Picker resources={many} />));
    // One page of 50 at a time, with the page in words.
    expect(rows()).toHaveLength(50);
    expect(accessibleName(rows()[0]!)).toBe("site-000");
    const pages = byRole("navigation", "Project list pages");
    expect(byRole("status", undefined, pages).textContent).toBe("Page 1 of 10");
    // A search narrows the list and the select-all button's count.
    await search("site-49");
    expect(rows()).toHaveLength(10);
    expect(accessibleName(rows()[0]!)).toBe("site-490");
    byRole("button", "Select results (10)");
    expect(queryByRole("navigation", "Project list pages")).toBeNull();
    // A search that matches nothing says so.
    await search("nothing like this");
    expect(rows()).toHaveLength(0);
    expect(hasText("No matching projects.")).toBe(true);
  });

  it("with none shows the empty state", async () => {
    ({ unmount } = await mountI18n(<Picker resources={[]} />));
    expect(rows()).toHaveLength(0);
    const empty = document.querySelector('[data-slot="empty-state"]');
    expect(empty?.textContent).toContain(
      "No projects found. Check the token’s scope.",
    );
    expect(queryByRole("navigation", "Project list pages")).toBeNull();
  });
});

describe("AppPicker's own unlisted line (re-review N5)", () => {
  it("never shows a raw placeholder when the caller passes no line", async () => {
    ({ unmount } = await mountI18n(
      <AppPicker
        texts="connections.projects"
        resources={[]}
        value={["prj_gone"]}
        onChange={() => {}}
      />,
    ));
    const text = document.body.textContent ?? "";
    expect(text).toContain("in the provider’s settings");
    expect(text).not.toMatch(/\{\w+\}/);
  });
});
