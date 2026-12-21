// @vitest-environment jsdom
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BRAND_ART } from "../brand/generated";

import { Logo, logoClearSpace, tileShift, type LogoVariant } from "./logo";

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
    const art = BRAND_ART["netrics-board"];
    const { arts } = logo(<Logo variant="board" flip />);
    const svg = arts[0]!;
    // The still board first: every path of the copy, unchanged.
    const still = [...svg.children].filter((el) => el.tagName === "path");
    expect(still.map((path) => path.getAttribute("d"))).toEqual(
      art.paths.map((path) => path.d),
    );
    // Over it, the brand's two flaps: the last tile's path, clipped above
    // and below the split line the copy draws (96 to 104 of 200).
    const flaps = [...svg.querySelectorAll('[data-slot="logo-flap"]')];
    expect(flaps.map((flap) => flap.getAttribute("data-flap"))).toEqual([
      "fall",
      "land",
    ]);
    for (const flap of flaps) {
      expect(
        [...flap.querySelectorAll("path")].map((p) => p.getAttribute("d")),
      ).toEqual([art.paths[art.lastTile]!.d]);
      expect(flap.getAttribute("style")).toContain(
        "transform-origin:50% 50.0000%",
      );
    }
    const clip = (flap: Element) =>
      svg
        .querySelector(
          flap.querySelector("g")!.getAttribute("clip-path")!.slice(4, -1),
        )!
        .querySelector("rect")!;
    expect(clip(flaps[0]!).getAttribute("height")).toBe("0.48");
    expect(clip(flaps[1]!).getAttribute("y")).toBe("0.52");
    // Only motion-safe animation classes, on the flaps only.
    const animated = [...svg.querySelectorAll("[class*='animate']")];
    expect(animated).toEqual(flaps);
    expect(flaps[0]!.getAttribute("class")!.split(" ")).toContain(
      "motion-safe:animate-flip-fall",
    );
    expect(flaps[1]!.getAttribute("class")!.split(" ")).toContain(
      "motion-safe:animate-flip-land",
    );
    for (const flap of flaps)
      expect(flap.getAttribute("class")).not.toMatch(/(^|\s)animate-/);
    // At rest (reduced motion): the bottom flap is folded away, the top
    // one lies on the tile: the still tile.
    expect(flaps[1]!.getAttribute("class")!.split(" ")).toContain("scale-y-0");
    expect(flaps[0]!.getAttribute("class")).not.toContain("scale-");
    // Two boards on one page do not share clip ids.
    const doc = new DOMParser().parseFromString(
      renderToStaticMarkup(
        <>
          <Logo variant="board" flip />
          <Logo variant="board" tone="on-brand" flip />
        </>,
      ),
      "text/html",
    );
    const ids = [...doc.querySelectorAll("clipPath")].map((c) => c.id);
    expect(new Set(ids).size).toBe(4);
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

  it("align tile: shifted by the room before the first tile, so the tile meets the start edge", () => {
    const plain = logo(<Logo variant="horizontal" />).root;
    expect(plain.getAttribute("data-align")).toBe("clear-space");
    expect(plain.getAttribute("style")).toBeNull();
    const { root } = logo(<Logo variant="horizontal" align="tile" />);
    expect(root.getAttribute("data-align")).toBe("tile");
    const art = BRAND_ART["netrics-horizontal"];
    const space = logoClearSpace(art);
    const share = space.x / (art.viewBox[2] + 2 * space.x);
    expect(tileShift(art)).toBeCloseTo(share, 10);
    expect(root.style.getPropertyValue("--logo-shift")).toBe(
      `${(share * 100).toFixed(4)}%`,
    );
    expect(root.getAttribute("class")).toContain(
      "[translate:calc(var(--logo-shift)*-1)_0]",
    );
    // The symbol's copy has padding of its own beside the tile.
    const symbol = BRAND_ART["netrics-symbol"];
    const symbolSpace = logoClearSpace(symbol);
    expect(tileShift(symbol)).toBeCloseTo(
      (symbolSpace.x + 36) / (symbol.viewBox[2] + 2 * symbolSpace.x),
      10,
    );
  });
});
