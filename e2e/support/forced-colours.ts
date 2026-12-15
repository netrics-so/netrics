import { expect, type Locator, type Page } from "@playwright/test";

/**
 * A pressed filter tile in forced colours (Windows high contrast, #1192):
 * its fill is the system's Highlight, its label HighlightText, and its
 * focus ring CanvasText, each equal to what the engine computes for the
 * keyword on a probe element; a resting tile's fill differs. Run under
 * `page.emulateMedia({ forcedColors: "active" })` on a group of tiles
 * with one pressed.
 */
export async function expectForcedColourTiles(
  page: Page,
  group: Locator,
): Promise<void> {
  expect(
    await page.evaluate(() => matchMedia("(forced-colors: active)").matches),
    "forced colours are emulated",
  ).toBe(true);
  const pressed = group.locator('button[aria-pressed="true"]');
  await expect(pressed).toHaveCount(1);
  // Keyboard first, so the focus that follows is focus-visible.
  await page.keyboard.press("Shift");
  await pressed.focus();
  const seen = await group.evaluate((element) => {
    const probe = document.createElement("div");
    probe.style.cssText =
      "forced-color-adjust:none;position:absolute;width:1px;height:1px";
    document.body.append(probe);
    const keyword = (name: string) => {
      probe.style.backgroundColor = name;
      return getComputedStyle(probe).backgroundColor;
    };
    const expected = {
      highlight: keyword("Highlight"),
      highlightText: keyword("HighlightText"),
      canvasText: keyword("CanvasText"),
    };
    probe.remove();
    const tiles = [...element.querySelectorAll("button")].map((button) => ({
      pressed: button.getAttribute("aria-pressed") === "true",
      background: getComputedStyle(button).backgroundColor,
      text: getComputedStyle(button.querySelector('[data-slot="truncate"]')!)
        .color,
      outline: getComputedStyle(button).outlineColor,
      outlineStyle: getComputedStyle(button).outlineStyle,
    }));
    return { expected, tiles };
  });
  const on = seen.tiles.find((tile) => tile.pressed)!;
  expect(on.background, "pressed fill: Highlight").toBe(
    seen.expected.highlight,
  );
  expect(on.text, "pressed text: HighlightText").toBe(
    seen.expected.highlightText,
  );
  expect(on.outlineStyle, "the focused pressed tile has its ring").toBe(
    "solid",
  );
  expect(on.outline, "its ring: CanvasText").toBe(seen.expected.canvasText);
  const resting = seen.tiles.filter((tile) => !tile.pressed);
  expect(resting.length).toBeGreaterThan(0);
  for (const tile of resting)
    expect(tile.background, "a resting tile is not Highlight").not.toBe(
      on.background,
    );
}
