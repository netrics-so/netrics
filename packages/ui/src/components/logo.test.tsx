// @vitest-environment jsdom
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BRAND_ART } from "../brand/generated";

import { Logo, logoClearSpace, type LogoVariant } from "./logo";

function logo(ui: ReactElement) {
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(ui),
    "text/html",
  );
  const root = doc.querySelector<HTMLElement>('[data-slot="logo"]')!;
  const arts = [...root.querySelectorAll<SVGElement>("svg")];
  return { root, arts };
}

const viewBox = (name: keyof typeof BRAND_ART) =>
  BRAND_ART[name].viewBox.join(" ");

describe("Logo", () => {
  it.each<[LogoVariant, keyof typeof BRAND_ART]>([
    ["symbol", "netrics-symbol"],
    ["horizontal", "netrics-horizontal"],
    ["board", "netrics-board"],
  ])("each variant renders its copy's viewBox (%s)", (variant, art) => {
    const { root, arts } = logo(<Logo variant={variant} />);
    expect(root.getAttribute("data-variant")).toBe(variant);
    expect(arts[0]!.getAttribute("viewBox")).toBe(viewBox(art));
    expect(arts[0]!.getAttribute("data-art")).toBe(art);
    // Every path of the copy, with its own fill: nothing redrawn or recoloured.
    const paths = [...arts[0]!.querySelectorAll("path")];
    expect(paths.map((path) => path.getAttribute("d"))).toEqual(
      BRAND_ART[art].paths.map((path) => path.d),
    );
    expect(paths.map((path) => path.getAttribute("fill"))).toEqual(
      BRAND_ART[art].paths.map((path) => path.fill),
    );
  });

  it("auto: the light cut, and the lockup's on-dark cut under the dark theme", () => {
    const { arts } = logo(<Logo variant="horizontal" />);
    expect(arts.map((art) => art.getAttribute("data-art"))).toEqual([
      "netrics-horizontal",
      "netrics-horizontal-on-dark",
    ]);
    expect(arts[0]!.getAttribute("class")).toContain("dark:hidden");
    expect(arts[1]!.getAttribute("class")).toMatch(/\bhidden\b/);
    expect(arts[1]!.getAttribute("class")).toContain("dark:block");
    // The orange tile reads on both: one cut for the symbol and the board.
    expect(logo(<Logo variant="symbol" />).arts).toHaveLength(1);
    expect(logo(<Logo variant="board" />).arts).toHaveLength(1);
  });

  it("tone on-brand uses the paper cut", () => {
    const cut = (variant: LogoVariant) =>
      logo(<Logo variant={variant} tone="on-brand" />).arts.map((art) =>
        art.getAttribute("data-art"),
      );
    expect(cut("symbol")).toEqual(["netrics-symbol-paper"]);
    expect(cut("board")).toEqual(["netrics-board-paper"]);
    expect(cut("horizontal")).toEqual(["netrics-horizontal-on-dark"]);
  });

  it("without label it is aria-hidden, with one it is an img with that name", () => {
    const hidden = logo(<Logo variant="symbol" />).root;
    expect(hidden.getAttribute("aria-hidden")).toBe("true");
    expect(hidden.hasAttribute("role")).toBe(false);
    const named = logo(<Logo variant="symbol" label="netrics" />).root;
    expect(named.getAttribute("role")).toBe("img");
    expect(named.getAttribute("aria-label")).toBe("netrics");
    expect(named.hasAttribute("aria-hidden")).toBe(false);
    // The drawings inside are never read on their own.
    for (const art of logo(<Logo variant="horizontal" label="netrics" />).arts)
      expect(art.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps the brand's clear space (a quarter of the tile's height) around the copy", () => {
    // The horizontal lockup is tight to the tile: a quarter of 216 on every side.
    const lockup = BRAND_ART["netrics-horizontal"];
    const space = logoClearSpace(lockup);
    expect(space.x).toBe(54);
    expect(space.top).toBe(54);
    expect(space.bottom).toBe(54);
    // The symbol's file has 36 and 20 units of its own around the tile.
    const symbol = logoClearSpace(BRAND_ART["netrics-symbol"]);
    expect(symbol).toEqual({ x: 18, top: 34, bottom: 34 });
    // The board's tiles are 200 high.
    expect(logoClearSpace(BRAND_ART["netrics-board"])).toEqual({
      x: 50,
      top: 50,
      bottom: 50,
    });
    const { arts } = logo(<Logo variant="horizontal" />);
    const style = arts[0]!.getAttribute("style")!;
    const total = lockup.viewBox[2] + 2 * 54;
    expect(style).toContain(
      `width:${((lockup.viewBox[2] / total) * 100).toFixed(4)}%`,
    );
    expect(style).toContain(`${((54 / total) * 100).toFixed(4)}%`);
  });

  it("flip sets the motion-safe class on the last tile only and nothing under reduced motion", () => {
    const { arts } = logo(<Logo variant="board" flip />);
    const animated = [...arts[0]!.querySelectorAll("[class*='animate']")];
    expect(animated).toHaveLength(1);
    const group = animated[0]!;
    expect(group.tagName.toLowerCase()).toBe("g");
    expect(group.getAttribute("class")!.split(" ")).toContain(
      "motion-safe:animate-flip",
    );
    // Only motion-safe: under reduced motion no class animates anything.
    expect(group.getAttribute("class")).not.toMatch(/(^|\s)animate-/);
    // The last tile: its outline and its split line, the last paths.
    const art = BRAND_ART["netrics-board"];
    expect(
      [...group.querySelectorAll("path")].map((path) => path.getAttribute("d")),
    ).toEqual(art.paths.slice(art.lastTile).map((path) => path.d));
    expect(art.paths.length - art.lastTile).toBe(2);
    // Without flip, and on the other variants, nothing moves.
    expect(
      renderToStaticMarkup(<Logo variant="board" />).includes("animate"),
    ).toBe(false);
    expect(
      renderToStaticMarkup(<Logo variant="symbol" flip />).includes("animate"),
    ).toBe(false);
  });

  it("passes native attributes and the caller's width to the root", () => {
    const { root } = logo(
      <Logo
        variant="horizontal"
        data-testid="brand"
        aria-describedby="x"
        id="logo"
        className="w-33"
      />,
    );
    expect(root.getAttribute("data-testid")).toBe("brand");
    expect(root.getAttribute("aria-describedby")).toBe("x");
    expect(root.id).toBe("logo");
    expect(root.getAttribute("class")).toContain("w-33");
  });
});
