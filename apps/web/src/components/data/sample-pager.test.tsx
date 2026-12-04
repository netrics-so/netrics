import { describe, expect, it } from "vitest";
import { renderI18n } from "@/lib/i18n/test-render";
import { SamplePager, type SamplePage } from "./sample-pager";

const rows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: String(index) }));
const page = (sample: Partial<SamplePage>): SamplePage => ({
  fields: [{ id: "id", name: "ID", type: "string", nullable: false }],
  rows: rows(100),
  truncated: true,
  warnings: [],
  ...sample,
});
const render = (
  sample: SamplePage,
  locale: "en" | "de" = "en",
  disabled = false,
) =>
  renderI18n(
    <SamplePager sample={sample} disabled={disabled} onPage={() => {}} />,
    locale,
  );

describe("sample row count and paging (#950)", () => {
  it.each([
    [
      "en",
      "Rows 1–100 of 1,234",
      '<button type="button" disabled="">Previous</button>',
      '<button type="button">Next</button>',
    ],
    [
      "de",
      "Zeilen 1–100 von 1.234",
      '<button type="button" disabled="">Zurück</button>',
      '<button type="button">Weiter</button>',
    ],
  ] as const)(
    "shows the full result's row count and pages it (%s)",
    (locale, range, previous, next) => {
      const html = render(page({ rowCount: 1234, offset: 0 }), locale);
      expect(html).toContain(range);
      expect(html).toContain(previous);
      expect(html).toContain(next);
    },
  );
  it("ends at the last page", () => {
    const html = render(
      page({ rowCount: 230, offset: 200, rows: rows(30), truncated: false }),
    );
    expect(html).toContain("Rows 201–230 of 230");
    expect(html).toContain('<button type="button">Previous</button>');
    expect(html).toContain('<button type="button" disabled="">Next</button>');
  });
  it.each([
    ["en", 1, "1 row"],
    ["en", 42, "42 rows"],
    ["de", 42, "42 Zeilen"],
  ] as const)(
    "counts a result that fits one page without paging (%s, %i)",
    (locale, count, text) => {
      const html = render(
        page({ rowCount: count, rows: rows(count), truncated: false }),
        locale,
      );
      expect(html).toContain(`>${text}</p>`);
      expect(html).not.toContain("<button");
    },
  );
  it("pauses paging while a newer sample is on its way", () => {
    const html = render(page({ rowCount: 1234, offset: 100 }), "en", true);
    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });
  it("says more than the sample when an older server sends no count", () => {
    expect(render(page({}))).toContain("More than 100 rows");
    expect(render(page({}), "de")).toContain("Mehr als 100 Zeilen");
  });
  it("says nothing while a source waits for its first report", () => {
    expect(render(page({ rowCount: null, rows: [], truncated: false }))).toBe(
      "",
    );
  });
});
