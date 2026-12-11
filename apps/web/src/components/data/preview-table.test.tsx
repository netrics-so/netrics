// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { DataField } from "@netrics/domain";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { allByRole, byRole, hasText } from "@/test/roles";

import { PreviewTable } from "./preview-table";

const FIELDS: DataField[] = [
  { id: "name", name: "Name", type: "string", nullable: false },
  {
    id: "amount",
    name: "Amount",
    type: "decimal",
    nullable: true,
    unit: "EUR",
  },
  { id: "paid", name: "Paid", type: "boolean", nullable: true },
];

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

const bodyRows = () =>
  allByRole("row").filter((row) => row.closest("tbody") !== null);

describe("PreviewTable", () => {
  it("shows that a preview has 0 rows, with its columns", async () => {
    mounted = await mountI18n(<PreviewTable fields={FIELDS} rows={[]} />);
    const table = byRole("table", "Preview rows");
    expect(allByRole("columnheader", undefined, table)).toHaveLength(3);
    expect(bodyRows()).toHaveLength(0);
    expect(hasText("No rows in this preview.")).toBe(true);
  });

  it("shows only the empty line when the preview has no columns", async () => {
    mounted = await mountI18n(<PreviewTable fields={[]} rows={[]} />);
    expect(allByRole("table")).toHaveLength(0);
    expect(hasText("No rows in this preview.")).toBe(true);
  });

  it("renders 500 rows", async () => {
    const rows = Array.from({ length: 500 }, (_, index) => ({
      name: `Row ${index}`,
      amount: String(index),
      paid: index % 2 === 0,
    }));
    mounted = await mountI18n(<PreviewTable fields={FIELDS} rows={rows} />);
    expect(bodyRows()).toHaveLength(500);
    expect(bodyRows()[499]!.textContent).toContain("Row 499");
  });

  it("cuts a 200-character cell without spaces, and the pane, not the page, scrolls", async () => {
    const long = "x".repeat(200);
    mounted = await mountI18n(
      <PreviewTable
        fields={FIELDS}
        rows={[{ name: long, amount: "1", paid: true }]}
      />,
    );
    const cut = bodyRows()[0]!.querySelector<HTMLElement>(
      '[data-slot="truncate"]',
    )!;
    expect(cut.textContent).toBe(long);
    // jsdom has no layout: the widths a browser gives a cut text.
    Object.defineProperty(cut, "scrollWidth", { value: 1600 });
    Object.defineProperty(cut, "clientWidth", { value: 160 });
    await act(async () => {
      cut.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      cut.dispatchEvent(new PointerEvent("pointerenter"));
    });
    expect(cut.getAttribute("title")).toBe(long);
    // The column is 10 rem whatever its text (its track; the cell takes
    // no width from its text); the table grows with its columns and the
    // box it sits in (the editor's pane) scrolls.
    expect(cut.closest("td")!.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["w-0", "min-w-full"]),
    );
    expect(
      cut
        .closest("table")!
        .style.getPropertyValue("--data-table-columns")
        .startsWith("minmax(10rem, 1fr)"),
    ).toBe(true);
    const frame = document.querySelector('[data-slot="data-table"]')!;
    expect(frame.getAttribute("data-overflow")).toBe("scroll");
    // It scrolls in a region named like the table (DataTable's), never
    // the page.
    const region = byRole("region", "Preview rows");
    expect(region.className).toMatch(/\boverflow-auto\b/);
    expect(region.className).toMatch(/\bmin-w-0\b/);
  });

  it("in an editor's pane, takes the pane's height for its region", async () => {
    mounted = await mountI18n(
      <PreviewTable fields={FIELDS} rows={[{ name: "A" }]} inPane />,
    );
    expect(
      document.querySelector('[data-slot="preview-table"]')!.className,
    ).toMatch(/\bh-full\b/);
    expect(byRole("region", "Preview rows")).toBeTruthy();
  });

  it("sets an empty value apart by its words and italics, not colour alone", async () => {
    mounted = await mountI18n(
      <PreviewTable fields={FIELDS} rows={[{ name: "A", amount: null }]} />,
    );
    const cells = allByRole("cell", undefined, bodyRows()[0]!);
    const empty = cells[1]!.querySelector("[data-null]")!;
    expect(empty.textContent).toBe("Empty (null)");
    expect(empty.className).toMatch(/\bitalic\b/);
    expect(cells[0]!.querySelector("[data-null]")).toBeNull();
  });

  it("scrolls to a column only when asked, never when rows change", async () => {
    const scrolled: string[] = [];
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this.textContent ?? "");
    };
    try {
      type Props = {
        rows: Array<Record<string, unknown>>;
        focusRequest: number;
      };
      let setter: (next: Props) => void = () => {};
      function Harness() {
        const [props, setProps] = useState<Props>({
          rows: [{ name: "A" }],
          focusRequest: 0,
        });
        setter = setProps;
        return (
          <PreviewTable
            fields={FIELDS}
            rows={props.rows}
            focusColumn="paid"
            focusRequest={props.focusRequest}
          />
        );
      }
      mounted = await mountI18n(<Harness />);
      expect(scrolled).toEqual([]);
      await act(async () => setter({ rows: [{ name: "B" }], focusRequest: 0 }));
      expect(scrolled).toEqual([]);
      await act(async () => setter({ rows: [{ name: "B" }], focusRequest: 1 }));
      expect(scrolled).toHaveLength(1);
      expect(scrolled[0]).toContain("Paid");
      // New rows with the same request: no scroll.
      await act(async () => setter({ rows: [{ name: "C" }], focusRequest: 1 }));
      expect(scrolled).toHaveLength(1);
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  it("names each column with its type and unit, and formats values", async () => {
    mounted = await mountI18n(
      <PreviewTable
        fields={FIELDS}
        rows={[{ name: "Anna", amount: 1234.5, paid: true }, { name: null }]}
      />,
      "de",
    );
    const headers = allByRole("columnheader").map((th) => [
      th.firstChild?.textContent,
      th.querySelector('[data-slot="data-table-header-description"]')
        ?.textContent,
    ]);
    expect(headers).toEqual([
      ["Name", "Text"],
      ["Amount", "Exakte Dezimalzahl · EUR"],
      ["Paid", "Wahr / falsch"],
    ]);
    const [first, second] = bodyRows();
    expect(first!.textContent).toContain("1.234,5");
    expect(first!.textContent).toContain("Wahr");
    expect(second!.textContent).toContain("Leer (null)");
  });

  it("escapes source values and keeps exact decimals readable", () => {
    const html = renderI18n(
      <PreviewTable
        fields={[
          { id: "text", name: "Name", type: "string", nullable: false },
          { id: "amount", name: "Amount", type: "decimal", nullable: false },
        ]}
        rows={[
          {
            text: "<script>private</script>",
            amount: "12345678901234567890.12",
          },
        ]}
      />,
    );
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("12345678901234567890.12");
  });

  it("says it is loading, and keeps the rows while a newer sample comes", async () => {
    mounted = await mountI18n(
      <PreviewTable fields={FIELDS} rows={[]} loading />,
    );
    expect(byRole("status").textContent).toBe("Loading preview…");
    expect(byRole("table").getAttribute("aria-busy")).toBe("true");
    await mounted.unmount();
    mounted = await mountI18n(
      <PreviewTable fields={FIELDS} rows={[{ name: "Kept" }]} refreshing />,
    );
    expect(bodyRows()[0]!.textContent).toContain("Kept");
    expect(
      document
        .querySelector('[data-slot="preview-table"]')!
        .getAttribute("aria-busy"),
    ).toBe("true");
  });
});
