import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { KeyValueList } from "./key-value-list";

const ITEMS = [
  { id: "account", term: "Account", value: "acct_1Nv0" },
  {
    id: "region",
    term: "Region",
    value: "eu-central",
    description: "Chosen when the source was connected.",
  },
  { id: "rows", term: "Rows", value: "12,480" },
];

describe("KeyValueList", () => {
  it("renders dt/dd pairs in order and a 200-character value wraps inside the dd", () => {
    const long = "a".repeat(200);
    const html = renderToStaticMarkup(
      <KeyValueList
        items={[...ITEMS, { id: "long", term: "Token", value: long }]}
      />,
    );
    expect(html).toMatch(/^<dl/);
    const terms = [...html.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map(
      (m) => m[1],
    );
    expect(terms).toEqual(["Account", "Region", "Rows", "Token"]);
    const values = [...html.matchAll(/<dd[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(values).toEqual(["acct_1Nv0", "eu-central", "12,480", long]);
    // Each dt is followed by its own dd.
    expect(html).toMatch(/<dt[^>]*>Region<\/dt><dd[^>]*>eu-central/);
    const longDd = html.match(new RegExp(`<dd[^>]*>${long}`))?.[0] ?? "";
    expect(longDd).toMatch(/class="[^"]*\bbreak-words\b/);
    expect(longDd).toMatch(/class="[^"]*\bmin-w-0\b/);
  });

  it("puts an item's description under its value", () => {
    const html = renderToStaticMarkup(<KeyValueList items={ITEMS} />);
    expect(html).toMatch(
      /<dd[^>]*>eu-central<p[^>]*>Chosen when the source was connected\.<\/p><\/dd>/,
    );
  });

  it("lays out two columns from the compact breakpoint only when asked", () => {
    const one = renderToStaticMarkup(<KeyValueList items={ITEMS} />);
    const two = renderToStaticMarkup(
      <KeyValueList items={ITEMS} columns={2} />,
    );
    const root = (html: string) => html.match(/^<dl[^>]*>/)?.[0] ?? "";
    expect(root(one)).not.toContain("compact:grid-cols-2");
    expect(root(two)).toContain("compact:grid-cols-2");
  });

  it("pads every row alike, so the last row ends the same whichever cell is taller", () => {
    for (const items of [ITEMS, ITEMS.slice(0, 2)]) {
      const html = renderToStaticMarkup(
        <KeyValueList items={items} columns={2} />,
      );
      const rows = [
        ...html.matchAll(/<div[^>]*data-slot="key-value-row"[^>]*>/g),
      ].map((m) => m[0].match(/class="([^"]*)"/)?.[1] ?? "");
      expect(rows).toHaveLength(items.length);
      // No row is padded differently by its position (last:, nth-last-…):
      // the list cancels the outer rows' padding at its own edges.
      for (const row of rows) {
        expect(row).toMatch(/\bpy-2\.5\b/);
        expect(row).not.toMatch(/\b(?:last|nth-last-\d|first):p[bt]-/);
      }
      expect(html.match(/^<dl[^>]*>/)?.[0]).toMatch(
        /(?:^|\s|")-my-2\.5(?:\s|")/,
      );
    }
  });
});
