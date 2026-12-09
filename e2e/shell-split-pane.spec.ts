import { expect, test, type Locator, type Page } from "@playwright/test";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * SplitPane in the gallery (the first example, an even split): the
 * divider works by keyboard alone (Review Focus 5) and by pointer, stops
 * at the limits, resets on a double click, never selects text while it
 * moves, and below 1020 px gives way to Edit | Preview tabs that keep the
 * hidden pane's input.
 */

function text(locale: Locale) {
  return (locale === "de" ? galleryDe : galleryEn).gallery
    .splitPane as typeof galleryEn.gallery.splitPane;
}

async function openGallery(page: Page, locale: Locale) {
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  const section = page.getByTestId("gallery-split-pane");
  await section.scrollIntoViewIfNeeded();
  return section;
}

const divider = (page: Page) => page.getByTestId("gallery-split-pane-divider");

/** The example's two panes, the form first. */
const panes = (divider: Locator) =>
  divider.locator(
    'xpath=ancestor::*[@data-slot="split-pane-body"][1]/*[@data-slot="split-pane-pane"]',
  );

/** The start pane's share of the two panes' widths, 0 to 1. */
async function share(divider: Locator): Promise<number> {
  const [start, end] = await panes(divider).evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect().width),
  );
  return start! / (start! + end!);
}

test.describe("split pane", () => {
  test("the divider is reachable by Tab and moves with the arrow keys; the panes' widths follow", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await openGallery(page, locale);
    const handle = divider(page);
    await expect(handle).toHaveRole("separator");
    await expect(handle).toHaveAccessibleName(t.divider);
    await expect(handle).toHaveAttribute("aria-valuenow", "50");
    expect(await share(handle)).toBeCloseTo(0.5, 2);

    // The form's last control, then Tab: the divider is next.
    await panes(handle).first().getByRole("textbox", { name: t.notes }).focus();
    await page.keyboard.press("Tab");
    await expect(handle).toBeFocused();

    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
    await expect(handle).toHaveAttribute("aria-valuenow", "60");
    await expect(handle).toHaveAttribute("aria-valuetext", "60 %");
    await expect.poll(() => share(handle)).toBeCloseTo(0.6, 2);

    await page.keyboard.press("Home");
    await expect(handle).toHaveAttribute("aria-valuenow", "25");
    await expect.poll(() => share(handle)).toBeCloseTo(0.25, 2);
    await page.keyboard.press("ArrowLeft");
    await expect(handle).toHaveAttribute("aria-valuenow", "25");

    await page.keyboard.press("End");
    await expect(handle).toHaveAttribute("aria-valuenow", "75");
    await expect.poll(() => share(handle)).toBeCloseTo(0.75, 2);

    // Shift+Tab goes back into the form; the page did not scroll sideways.
    await page.keyboard.press("Shift+Tab");
    await expect(
      panes(handle).first().getByRole("textbox", { name: t.notes }),
    ).toBeFocused();
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  });

  test("a long unbroken value scrolls inside its pane and never widens the page", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    // Side by side at 1280 px: the editor example, and the one in a plain
    // flex item without min-w-0 (whose content alone would size it).
    await page.setViewportSize({ width: 1280, height: 800 });
    const section = await openGallery(page, locale);
    for (const id of [
      "gallery-split-pane-divider",
      "gallery-split-pane-unbroken",
    ]) {
      const scroll = panes(page.getByTestId(id))
        .first()
        .locator('[data-slot="split-pane-scroll"]');
      await expect(scroll).toContainText("invoice_line_item_amount_paid");
      expect(
        await scroll.evaluate((pane) => pane.scrollWidth > pane.clientWidth),
      ).toBe(true);
    }
    await expectNoHorizontalOverflow(page);
    await divider(page).focus();
    await page.keyboard.press("Home");
    await expectNoHorizontalOverflow(page);

    // Stacked at 900 px, where the gallery's column sizes to its content.
    await page.setViewportSize({ width: 900, height: 800 });
    const edits = section.getByRole("tabpanel", { name: text(locale).edit });
    await expect(edits).toHaveCount(3);
    for (const edit of await edits.all())
      await expect(edit).toContainText(
        /Monthly|Monatlich|invoice_line_item_amount_paid/,
      );
    await expect(edits.first()).toContainText("invoice_line_item_amount_paid");
    await expect(edits.last()).toContainText("invoice_line_item_amount_paid");
    await expectNoHorizontalOverflow(page);
  });

  for (const width of [1280, 900]) {
    test(`nothing of a split pane lies outside its own box at ${width} px`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 800 });
      const section = await openGallery(page, testInfo.project.name as Locale);
      const roots = section.locator('[data-slot="split-pane"]');
      await expect(roots).toHaveCount(3);
      const problems = await roots.evaluateAll((elements) =>
        elements.flatMap((root, index) => {
          const box = root.getBoundingClientRect();
          const out: string[] = [];
          if (
            root.scrollWidth > root.clientWidth ||
            root.scrollHeight > root.clientHeight
          )
            out.push(
              `#${index} holds ${root.scrollWidth}x${root.scrollHeight} in ${root.clientWidth}x${root.clientHeight}`,
            );
          for (const part of root.querySelectorAll<HTMLElement>(
            '[data-slot="split-pane-pane"], [data-slot="split-pane-scroll"], [data-slot="split-pane-handle"]',
          )) {
            const inner = part.getBoundingClientRect();
            if (inner.width === 0) continue;
            if (
              inner.left < box.left - 0.5 ||
              inner.top < box.top - 0.5 ||
              inner.right > box.right + 0.5 ||
              inner.bottom > box.bottom + 0.5
            )
              out.push(
                `#${index} ${part.dataset.slot} at ${Math.round(inner.left)},${Math.round(inner.top)}..${Math.round(inner.right)},${Math.round(inner.bottom)} outside ${Math.round(box.left)},${Math.round(box.top)}..${Math.round(box.right)},${Math.round(box.bottom)}`,
              );
          }
          return out;
        }),
      );
      expect(problems).toEqual([]);
    });
  }

  test("a pane focused by keyboard shows its ring inside its own box", async ({
    page,
  }, testInfo) => {
    await openGallery(page, testInfo.project.name as Locale);
    const handle = divider(page);
    await handle.focus();
    // Tab from the divider: the preview pane, a scroll area.
    await page.keyboard.press("Tab");
    const preview = panes(handle)
      .last()
      .locator('[data-slot="split-pane-scroll"]');
    await expect(preview).toBeFocused();
    const ring = await preview.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        visible: element.matches(":focus-visible"),
        style: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
        offset: parseFloat(style.outlineOffset),
      };
    });
    expect(ring.visible).toBe(true);
    expect(ring.style).toBe("solid");
    expect(ring.width).toBeGreaterThan(0);
    // Inside: the offset takes the whole width back in.
    expect(ring.offset).toBeLessThanOrEqual(-ring.width);
  });

  test("at 1024 px the panes' widths are exactly the ratio at 25, 50 and 75 %", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await openGallery(page, testInfo.project.name as Locale);
    const handle = divider(page);
    await expect(handle).toBeVisible();
    // Exact to a twentieth of a percent: the panes' boxes are their
    // shares, nothing added (no padding or margin on the flex items).
    await handle.focus();
    await page.keyboard.press("Home");
    await expect(handle).toHaveAttribute("aria-valuenow", "25");
    await expect.poll(() => share(handle)).toBeCloseTo(0.25, 3);
    await handle.dblclick();
    await expect(handle).toHaveAttribute("aria-valuenow", "50");
    await expect.poll(() => share(handle)).toBeCloseTo(0.5, 3);
    await page.keyboard.press("End");
    await expect(handle).toHaveAttribute("aria-valuenow", "75");
    await expect.poll(() => share(handle)).toBeCloseTo(0.75, 3);
  });

  test("dragging past the limit stops at 75 %", async ({ page }, testInfo) => {
    await openGallery(page, testInfo.project.name as Locale);
    const handle = divider(page);
    const box = (await handle.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    // Through the end pane and beyond the window's edge.
    for (let x = box.x + box.width / 2; x < 1270; x += 40)
      await page.mouse.move(x, y);
    await page.mouse.move(1279, y);
    // While it moves, the split follows the pointer at once.
    expect(await share(handle)).toBeCloseTo(0.75, 2);
    await page.mouse.up();
    await expect(handle).toHaveAttribute("aria-valuenow", "75");
    expect(await share(handle)).toBeCloseTo(0.75, 2);

    // And to the other side.
    const moved = (await handle.boundingBox())!;
    await page.mouse.move(moved.x + moved.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(400, y, { steps: 8 });
    await page.mouse.move(0, y, { steps: 4 });
    await page.mouse.up();
    await expect(handle).toHaveAttribute("aria-valuenow", "25");
    expect(await share(handle)).toBeCloseTo(0.25, 2);
  });

  test("double click resets", async ({ page }, testInfo) => {
    await openGallery(page, testInfo.project.name as Locale);
    const handle = divider(page);
    await handle.focus();
    await page.keyboard.press("Home");
    await expect(handle).toHaveAttribute("aria-valuenow", "25");
    await handle.dblclick();
    await expect(handle).toHaveAttribute("aria-valuenow", "50");
    await expect.poll(() => share(handle)).toBeCloseTo(0.5, 2);
  });

  test("at 900 px there is no divider and the Edit/Preview tabs switch the pane", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.setViewportSize({ width: 900, height: 900 });
    const section = await openGallery(page, locale);
    await expect(divider(page)).toBeHidden();

    const tabs = section.getByRole("tablist", { name: t.tabs }).first();
    const edit = tabs.getByRole("tab", { name: t.edit });
    const preview = tabs.getByRole("tab", { name: t.preview });
    await expect(edit).toHaveAttribute("aria-selected", "true");
    const editPane = section.getByRole("tabpanel", { name: t.edit }).first();
    const name = editPane.getByRole("textbox", { name: t.name });
    await expect(name).toBeVisible();
    await expect(
      section.getByRole("heading", { name: t.previewTitle }).first(),
    ).toBeHidden();

    // Unsaved input survives a look at the preview.
    await name.fill("Revenue per seat");
    await preview.click();
    await expect(preview).toHaveAttribute("aria-selected", "true");
    await expect(
      section.getByRole("heading", { name: t.previewTitle }).first(),
    ).toBeVisible();
    await expect(name).toBeHidden();

    // By keyboard: the arrow keys move between the tabs.
    await preview.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(edit).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(edit).toHaveAttribute("aria-selected", "true");
    await expect(name).toBeVisible();
    await expect(name).toHaveValue("Revenue per seat");
  });

  test("text inside a pane is not selected by a drag", async ({
    page,
  }, testInfo) => {
    await openGallery(page, testInfo.project.name as Locale);
    const handle = divider(page);
    const box = (await handle.boundingBox())!;
    const y = box.y + box.height / 3;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    // Across the form's labels and descriptions, then back over the preview.
    await page.mouse.move(box.x - 300, y + 120, { steps: 10 });
    await page.mouse.move(box.x + 200, y - 40, { steps: 10 });
    await page.mouse.up();
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
      "",
    );
    // The drag took effect, the divider kept the focus without a ring.
    await expect(handle).not.toHaveAttribute("aria-valuenow", "50");
    await expect(handle).toBeFocused();
    expect(await handle.evaluate((el) => el.matches(":focus-visible"))).toBe(
      false,
    );
  });
});
