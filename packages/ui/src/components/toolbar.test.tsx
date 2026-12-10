// @vitest-environment jsdom
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, click, mount } from "../test/dom";

import { Toolbar } from "./toolbar";

afterEach(cleanup);

function Searchable({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <Toolbar
      label="Filter sources"
      search={{
        value,
        onValueChange: setValue,
        label: "Search sources",
        placeholder: "Search",
        clearLabel: "Clear search",
      }}
      count={`${value ? 1 : 12} of 12`}
    />
  );
}

const input = () =>
  document.querySelector<HTMLInputElement>(
    '[data-slot="toolbar-search"] input',
  )!;
const clear = () =>
  document.querySelector<HTMLButtonElement>('[aria-label="Clear search"]');

describe("Toolbar", () => {
  it("is a search landmark named by its label, with native attributes", () => {
    const html = renderToStaticMarkup(
      <Toolbar label="Filter sources" data-testid="bar" aria-describedby="n" />,
    );
    expect(html).toMatch(/^<div[^>]*role="search"/);
    expect(html).toContain('aria-label="Filter sources"');
    expect(html).toContain('data-slot="toolbar"');
    expect(html).toContain('data-testid="bar"');
    expect(html).toContain('aria-describedby="n"');
  });

  it("the count is a polite live region", () => {
    const html = renderToStaticMarkup(
      <Toolbar label="Filter" count="12 of 40" />,
    );
    expect(html).toMatch(/<[^>]*aria-live="polite"[^>]*>12 of 40</);
  });

  it("the clear button appears only with a value and empties it", async () => {
    await mount(<Searchable />);
    expect(input().getAttribute("aria-label")).toBe("Search sources");
    expect(input().getAttribute("placeholder")).toBe("Search");
    expect(clear()).toBeNull();
    await cleanup();
    await mount(<Searchable initial="bill" />);
    expect(input().value).toBe("bill");
    // A 44 px touch target on phones.
    expect(clear()!.className.split(/\s+/)).toContain("max-phone:size-11");
    await click(clear()!);
    expect(input().value).toBe("");
    expect(clear()).toBeNull();
    // The focus stays in the field, ready for the next search.
    expect(document.activeElement).toBe(input());
  });

  it("German labels render without a fixed width", () => {
    const html = renderToStaticMarkup(
      <Toolbar
        label="Quellen filtern"
        search={{
          value: "",
          onValueChange: () => {},
          label: "Quellen durchsuchen",
          placeholder: "Nach Name, Projekt oder Verbindungstyp suchen",
          clearLabel: "Suche zurücksetzen",
        }}
        filters={<span>Status: Synchronisierung fehlgeschlagen</span>}
        count="12 von 40 Datenquellen"
      />,
    );
    const root = html.match(/^<div[^>]*class="([^"]*)"/)![1]!;
    expect(root).not.toMatch(/(^|\s)w-\[/);
    expect(root).toMatch(/\bflex-wrap\b/);
  });
});
