// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { byRole, queryByRole } from "@/test/roles";

import { choicesOf } from "./measure-fixtures";
import { TableVersionField } from "./table-version";

// Moved from table-measure-fields.test.tsx (web UI redesign, stage 5,
// Task 15): a preparation output's version (#947).

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

const version = (n: number, outputs: Record<string, string[]>) => ({
  version: n,
  createdAt: "2026-11-20T10:00:00.000Z",
  outputs: Object.fromEntries(
    Object.entries(outputs).map(([output, ids]) => [
      output,
      ids.map((field) => ({
        id: field,
        name: field.toUpperCase(),
        type: "number" as const,
        nullable: false,
      })),
    ]),
  ),
});

describe("a preparation's version (#947)", () => {
  it("keeps a pinned version that is not listed", async () => {
    mounted = await mountI18n(
      <TableVersionField
        output="kept"
        latest={3}
        pinned={2}
        versions={null}
        onChange={() => {}}
      />,
    );
    const field = byRole("combobox", "Version");
    expect(field.textContent).toContain("Version 2");
    expect((await choicesOf(field)).map((choice) => choice.name)).toEqual([
      "Follow latest published (now version 3)",
      "Version 2",
    ]);
  });

  it("loads older versions of a preparation on request", async () => {
    let loads = 0;
    mounted = await mountI18n(
      <TableVersionField
        output="kept"
        latest={30}
        pinned={undefined}
        versions={[]}
        hasMore
        onLoadMore={() => loads++}
        onChange={() => {}}
      />,
    );
    byRole("button", "Load older versions").click();
    expect(loads).toBe(1);
    await mounted.unmount();
    mounted = await mountI18n(
      <TableVersionField
        output="kept"
        latest={30}
        pinned={undefined}
        versions={[]}
        onChange={() => {}}
      />,
    );
    expect(queryByRole("button", "Load older versions")).toBeNull();
  });

  it("offers only versions with the output, and marks a saved one without it", async () => {
    const versions = [
      version(4, { other: ["x"] }),
      version(3, { kept: ["team"], other: ["x"] }),
      version(2, { kept: ["team"] }),
    ];
    mounted = await mountI18n(
      <TableVersionField
        output="kept"
        latest={3}
        pinned={undefined}
        versions={versions}
        onChange={() => {}}
      />,
    );
    expect(
      (await choicesOf(byRole("combobox", "Version"))).map(
        (choice) => choice.name,
      ),
    ).toEqual([
      "Follow latest published (now version 3)",
      "Version 3, published Nov 20, 2026",
      "Version 2, published Nov 20, 2026",
    ]);
    await mounted.unmount();
    mounted = await mountI18n(
      <TableVersionField
        output="kept"
        latest={3}
        pinned={4}
        versions={versions}
        onChange={() => {}}
      />,
    );
    const invalid = byRole("combobox", "Version");
    expect(invalid.getAttribute("aria-invalid")).toBe("true");
    expect(invalid.textContent).toContain(
      "Version 4 (does not have this table)",
    );
  });
});
