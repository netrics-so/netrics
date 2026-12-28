import { expect, test, type Page } from "@playwright/test";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";

/**
 * Link tabs and filter tiles in the gallery. The "tabs" section's link
 * tabs keep their tab in `?galleryTab=` as a detail page keeps it in
 * `?tab=`: a tab is a link, so reload and Back keep their meaning, and a
 * value typed by hand that names no tab shows the default one (Review
 * Focus 4). The "stat-tiles" section's filter tiles are toggles the
 * keyboard presses and assistive technology hears as pressed.
 */

function text(locale: Locale) {
  return (locale === "de" ? galleryDe : galleryEn).gallery;
}

async function openGallery(page: Page, locale: Locale, query = "") {
  await gotoReady(page, `/gallery?theme=light&locale=${locale}${query}`);
}

const tabs = (page: Page) => page.getByTestId("gallery-link-tabs");
const shown = (page: Page) => page.getByTestId("gallery-link-tabs-page");

test.describe("link tabs", () => {
  test("a link tab changes the URL, reload keeps it, Back returns to the previous tab", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale).tabs;
    await openGallery(page, locale);
    const nav = page.getByRole("navigation", { name: t.label });
    await expect(nav).toHaveCount(1);
    await nav.scrollIntoViewIfNeeded();
    // Links in a navigation, not a tablist; the default tab is current.
    await expect(nav.getByRole("tab")).toHaveCount(0);
    await expect(nav.getByRole("link")).toHaveCount(3);
    const overview = nav.getByRole("link", { name: t.overview });
    const history = nav.getByRole("link", { name: t.history });
    await expect(overview).toHaveAttribute("aria-current", "page");
    await expect(history).not.toHaveAttribute("aria-current", /.*/);
    await expect(shown(page)).toHaveText(t.overviewText);

    // By keyboard: Tab from the current tab reaches the next, Enter opens it.
    await overview.focus();
    await page.keyboard.press("Tab");
    await expect(history).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/[?&]galleryTab=history\b/);
    await expect(history).toHaveAttribute("aria-current", "page");
    await expect(overview).not.toHaveAttribute("aria-current", /.*/);
    await expect(shown(page)).toHaveText(t.historyText);
    // The theme and language stay with the URL.
    expect(new URL(page.url()).searchParams.get("locale")).toBe(locale);
    expect(new URL(page.url()).searchParams.get("theme")).toBe("light");

    // A click on a third tab.
    await nav.getByRole("link", { name: t.settings }).click();
    await expect(page).toHaveURL(/[?&]galleryTab=settings\b/);
    await expect(shown(page)).toHaveText(t.settingsText);

    // Reload keeps the tab.
    await page.reload();
    await expect(
      tabs(page).getByRole("link", { name: t.settings }),
    ).toHaveAttribute("aria-current", "page");
    await expect(shown(page)).toHaveText(t.settingsText);

    // Back returns to the previous tab, then to the default one, whose
    // URL has no parameter.
    await page.goBack();
    await expect(page).toHaveURL(/[?&]galleryTab=history\b/);
    await expect(
      tabs(page).getByRole("link", { name: t.history }),
    ).toHaveAttribute("aria-current", "page");
    await expect(shown(page)).toHaveText(t.historyText);
    await page.goBack();
    expect(new URL(page.url()).searchParams.has("galleryTab")).toBe(false);
    await expect(
      tabs(page).getByRole("link", { name: t.overview }),
    ).toHaveAttribute("aria-current", "page");
    await expect(shown(page)).toHaveText(t.overviewText);
  });

  test("an unknown tab value shows the default tab", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale).tabs;
    for (const query of [
      "&galleryTab=nope",
      "&galleryTab=",
      "&galleryTab=history&galleryTab=settings",
      "&galleryTab=History",
    ]) {
      await openGallery(page, locale, query);
      const current = tabs(page).locator('[aria-current="page"]');
      await expect(current, query).toHaveCount(1);
      await expect(current, query).toContainText(t.overview);
      await expect(shown(page), query).toHaveText(t.overviewText);
    }
  });
});

test.describe("link tabs drawn by the server", () => {
  // The server's markup alone, as a phone draws it before the page
  // hydrates: the current tab is shown whole, clear of the fade, where the
  // list stays after hydration (the list snaps to the current tab at its
  // first layout, tabs.tsx).
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 700 } });

  test("show the current tab whole before any script runs", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale).tabs;
    await page.goto(
      `/gallery?theme=light&locale=${locale}&galleryTab=settings`,
    );
    const list = tabs(page).getByRole("list");
    const current = tabs(page).getByRole("link", { name: t.settings });
    await expect(current).toHaveAttribute("aria-current", "page");
    const place = await list.evaluate((element) => {
      const link = element.querySelector<HTMLElement>('[aria-current="page"]')!;
      return {
        overflows: element.scrollWidth > element.clientWidth + 1,
        left: link.offsetLeft - element.scrollLeft,
        right: link.offsetLeft + link.offsetWidth - element.scrollLeft,
        width: element.clientWidth,
        scrolled: element.scrollLeft,
      };
    });
    // The list holds more than it shows at 320 px, else this proves nothing.
    expect(place.overflows).toBe(true);
    // Scrolled to show it whole (the last tab: at the list's end).
    expect(place.scrolled).toBeGreaterThan(0);
    expect(place.left).toBeGreaterThanOrEqual(0);
    expect(place.right).toBeLessThanOrEqual(place.width + 1);
  });
});

test.describe("link tabs before hydration", () => {
  // Scripts on, the client's chunks blocked: the page never hydrates (a
  // slow phone, a failed bundle). The list first shows the current tab,
  // then stops snapping on its own, so every tab stays reachable by
  // scrolling and by keyboard focus.
  test.use({ viewport: { width: 320, height: 700 } });

  test("show the current tab, then let every tab be scrolled to and focused", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale).tabs;
    await page.route("**/_next/static/chunks/**/*.js", (route) =>
      route.abort(),
    );
    await page.goto(
      `/gallery?theme=light&locale=${locale}&galleryTab=settings`,
    );
    const list = tabs(page).getByRole("list");
    await expect(
      tabs(page).getByRole("link", { name: t.settings }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      await list.evaluate((element) => element.scrollLeft),
    ).toBeGreaterThan(0);
    expect(
      await list.evaluate((element) =>
        element.hasAttribute("data-scroll-ready"),
      ),
    ).toBe(false);
    // Unhydrated, it stops snapping by itself.
    await expect
      .poll(() =>
        list.evaluate((element) => getComputedStyle(element).scrollSnapType),
      )
      .toBe("none");
    // A scroll back to the first tab stays there.
    await list.evaluate((element) => element.scrollTo({ left: 0 }));
    await expect
      .poll(() => list.evaluate((element) => element.scrollLeft))
      .toBe(0);
    // The first link, focused from the list's end, is not hidden: at
    // least part of it is in view (the list does not snap it away).
    await list.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    await tabs(page).getByRole("link", { name: t.overview }).focus();
    await expect
      .poll(() =>
        list.evaluate((element) => {
          const link = element.querySelector("a")!;
          return link.offsetLeft + link.offsetWidth - element.scrollLeft;
        }),
      )
      .toBeGreaterThan(0);
  });
});

test.describe("filter tiles", () => {
  test("filter tiles toggle with Space and Enter and announce pressed", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale).statTiles;
    await openGallery(page, locale);
    const group = page.getByRole("group", { name: t.filtersLabel });
    await group.scrollIntoViewIfNeeded();
    await expect(group.getByRole("button")).toHaveCount(4);
    const all = group.getByRole("button", { name: t.all });
    const healthy = group.getByRole("button", { name: t.healthy });
    const failing = group.getByRole("button", { name: t.failing });
    /** The one pressed tile: a single choice, announced as pressed. */
    const onlyPressed = async (tile: typeof all) => {
      await expect(group.getByRole("button", { pressed: true })).toHaveCount(1);
      await expect(tile).toHaveAttribute("aria-pressed", "true");
    };

    // No status filter: "All sources" is pressed, the others are not.
    await onlyPressed(all);
    await expect(healthy).toHaveAttribute("aria-pressed", "false");
    // The name says the label and the figure.
    await expect(healthy).toHaveAccessibleName(
      new RegExp(`^${t.healthy}\\s*${t.healthyValue}$`),
    );

    // Space chooses a status; Enter on it again goes back to All.
    await healthy.focus();
    await page.keyboard.press("Space");
    await onlyPressed(healthy);
    await expect(all).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Enter");
    await onlyPressed(all);
    await expect(healthy).toBeFocused();

    // Choosing another status moves the choice; All brings it back.
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(failing).toBeFocused();
    await page.keyboard.press("Space");
    await onlyPressed(failing);
    await expect(healthy).toHaveAttribute("aria-pressed", "false");
    await all.focus();
    await page.keyboard.press("Enter");
    await onlyPressed(all);
    // All pressed again stays pressed: there is always one choice.
    await page.keyboard.press("Space");
    await onlyPressed(all);
  });
});
