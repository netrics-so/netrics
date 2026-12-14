// @vitest-environment jsdom
import { useState, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { DataField } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { choose, click, optionsOf } from "@/test/interact";
import { allByRole, byRole } from "@/test/roles";

import { ColumnChecks, ColumnSelect } from "./columns";

const FIELDS: DataField[] = [
  { id: "day", name: "Day", type: "date", nullable: false },
  { id: "app", name: "App", type: "string", nullable: true },
  { id: "amount", name: "Amount", type: "decimal", nullable: true },
];

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

let latest: unknown;
function Stateful<T>({
  initial,
  children,
}: {
  initial: T;
  children: (value: T, set: (next: T) => void) => ReactNode;
}) {
  const [value, setValue] = useState(initial);
  latest = value;
  return (
    <>
      {children(value, (next) => {
        latest = next;
        setValue(next);
      })}
    </>
  );
}

describe("ColumnSelect", () => {
  it("offers the columns and chooses one", async () => {
    mounted = await mountI18n(
      <Stateful initial="">
        {(value, set) => (
          <ColumnSelect
            label="Column"
            fields={FIELDS}
            value={value}
            onChange={set}
          />
        )}
      </Stateful>,
    );
    const column = byRole("combobox", "Column");
    expect(column.textContent).toContain("Choose…");
    expect(await optionsOf(column)).toEqual(["Day", "App", "Amount"]);
    await choose(column, "Amount");
    expect(latest).toBe("amount");
  });

  it("clears an optional column with None", async () => {
    mounted = await mountI18n(
      <Stateful initial="app">
        {(value, set) => (
          <ColumnSelect
            label="Column"
            fields={FIELDS}
            value={value}
            empty
            onChange={set}
          />
        )}
      </Stateful>,
      "de",
    );
    await choose(byRole("combobox", "Column"), "Keine");
    expect(latest).toBe("");
  });
});

describe("ColumnChecks", () => {
  it("is a named group of checkboxes", async () => {
    mounted = await mountI18n(
      <Stateful initial={["day"]}>
        {(value, set) => (
          <ColumnChecks
            label="Keep columns"
            fields={FIELDS}
            value={value}
            onChange={set}
          />
        )}
      </Stateful>,
    );
    const group = byRole("group", "Keep columns");
    expect(allByRole("checkbox", undefined, group)).toHaveLength(3);
    expect(byRole("checkbox", "Day").getAttribute("aria-checked")).toBe("true");
    await click(byRole("checkbox", "Amount"));
    expect(latest).toEqual(["day", "amount"]);
  });
});

describe("a column whose id is none", () => {
  const withNone: DataField[] = [
    ...FIELDS,
    { id: "none", name: "None column", type: "string", nullable: true },
  ];

  it("is chosen as itself, never read as no column", async () => {
    mounted = await mountI18n(
      <Stateful initial="app">
        {(value, set) => (
          <ColumnSelect
            label="Column"
            fields={withNone}
            value={value}
            empty
            onChange={set}
          />
        )}
      </Stateful>,
    );
    const column = byRole("combobox", "Column");
    // "None" and the column are two options.
    expect(await optionsOf(column)).toEqual([
      "None",
      "Day",
      "App",
      "Amount",
      "None column",
    ]);
    await choose(column, "None column");
    expect(latest).toBe("none");
    expect(column.textContent).toContain("None column");
    await choose(column, "None");
    expect(latest).toBe("");
  });
});

// A count reads every type (aggregateAcceptsField), so its column is never
// "unfit"; its chosen column, structured data included, can be cleared.

describe("a required column in a form", () => {
  it("blocks the form's submit while empty, as the native select did", async () => {
    const submitted: string[] = [];
    function Form({ value }: { value: string }) {
      return (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submitted.push(value);
          }}
        >
          <ColumnSelect
            label="Column"
            fields={FIELDS}
            value={value}
            onChange={() => {}}
          />
          <button type="submit">Apply</button>
        </form>
      );
    }
    mounted = await mountI18n(<Form value="" />);
    const form = document.querySelector("form")!;
    expect(byRole("combobox", "Column").getAttribute("aria-required")).toBe(
      "true",
    );
    // The Select's hidden input carries `required`: the form is invalid
    // and the browser does not submit it (requestSubmit validates).
    expect(form.checkValidity()).toBe(false);
    expect(form.querySelector("input:invalid")).not.toBeNull();
    await mounted.unmount();
    mounted = await mountI18n(<Form value="day" />);
    expect(document.querySelector("form")!.checkValidity()).toBe(true);
  });
});
