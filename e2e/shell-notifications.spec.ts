import { expect, test, type Locator, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { NOTICE_MS } from "../apps/web/src/lib/notify/notice-queue.ts";
import { pauseClockSoon } from "./support/clock.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import { shortcutReady } from "./support/shortcuts.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady } from "./support/ready.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * Notifications in the search pill (spec "Search and notifications"):
 * the gallery's notification section mounts the provider,
 * the pill and the bottom bar with trigger buttons; one test proves the
 * pill in the real top bar with a real caller (a project switch refused
 * after its popover closed). Time runs on Playwright's clock: the 5 s
 * timer is fast-forwarded, never waited for. The clock still runs with
 * the wall clock between the steps; a test that checks a notice is still
 * there before its time is up stops it (stopTime), so a slow runner
 * cannot use up the time in between (#1153).
 */

const galleryText = (locale: Locale) =>
  (locale === "de" ? galleryDe : galleryEn).gallery
    .notifications as typeof galleryEn.gallery.notifications;
const shellText = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;

/** The pause between two queued notices: the pill rests for --dur-slow. */
const REST_MS = 400;

let pageErrors: Error[] = [];
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error));
});
test.afterEach(() => {
  expect(pageErrors, "errors in the page").toEqual([]);
});

/** The gallery in the test's language, on Playwright's clock. */
async function openGallery(page: Page, locale: Locale) {
  await page.clock.install();
  await gotoReady(page, `/gallery?locale=${locale}`);
  const section = page.getByTestId("gallery-notifications");
  await section.scrollIntoViewIfNeeded();
  const pill = page.getByTestId("search-pill");
  await expect(pill).toHaveAttribute("data-state", "rest");
  return {
    t: galleryText(locale),
    pill,
    trigger: (name: string) => section.getByTestId(`notify-${name}`),
  };
}

/**
 * Stops the page's clock: from here on only fastForward moves it. For a
 * test that checks a notice still shows shortly before it is due to go
 * (NOTICE_MS - 1000): with the clock running, the wall-clock time the
 * test's own steps take (a second and more on a busy runner) counts
 * towards the 5 s too, and the notice is gone early (#1153). Not for
 * tests whose next notice waits for the pill's rest (a timer too).
 */
async function stopTime(page: Page) {
  // A little ahead of now (nothing is due at rest).
  await pauseClockSoon(page, 1000);
}

/** The notice in the pill (from 900 px up). */
const pillNotice = (pill: Locator) => pill.getByTestId("notice");

async function expectShowing(pill: Locator, title: string, kind?: string) {
  await expect(pill).toHaveAttribute("data-state", "notice");
  await expect(pillNotice(pill)).toContainText(title);
  if (kind) await expect(pill).toHaveAttribute("data-kind", kind);
}

async function expectRest(pill: Locator) {
  await expect(pill).toHaveAttribute("data-state", "rest");
}

test("a success shows title, detail and action, then search again after about 5 s", async ({
  page,
}, testInfo) => {
  const { t, pill, trigger } = await openGallery(
    page,
    testInfo.project.name as Locale,
  );
  await stopTime(page);
  await trigger("success").click();
  await expectShowing(pill, t.savedTitle, "success");
  await expect(pillNotice(pill)).toContainText(t.savedDetail);
  await expect(pill.getByTestId("notice-action")).toHaveText(t.undo);
  // One line, one object: the pill itself is the notice.
  await expect(pill.getByTestId("notice")).toHaveCount(1);

  await page.clock.fastForward(NOTICE_MS - 1000);
  await expectShowing(pill, t.savedTitle);
  await page.clock.fastForward(1500);
  await expectRest(pill);
  // Its content faded out with it and is gone from view and focus.
  await expect(pill.getByTestId("notice-action")).toBeHidden();
});

test("the width fits the message, whatever the arrival's scale", async ({
  page,
}, testInfo) => {
  const { t, pill, trigger } = await openGallery(
    page,
    testInfo.project.name as Locale,
  );
  const width = () =>
    pill.evaluate((el) =>
      getComputedStyle(el).getPropertyValue("--pill-width"),
    );
  await trigger("success").click();
  await expectShowing(pill, t.savedTitle);
  await expect.poll(width).toMatch(/px$/);
  const plain = await width();
  await pill.click();
  await expectRest(pill);
  // Scaled while it measures (the bump is a scale): the same width.
  await pill.evaluate((el) =>
    el.style.setProperty("scale", "1.5", "important"),
  );
  await trigger("success").click();
  await expectShowing(pill, t.savedTitle);
  expect(await width()).toBe(plain);
});

test("hover keeps a notice; leaving lets it go", async ({ page }, testInfo) => {
  const { t, pill, trigger } = await openGallery(
    page,
    testInfo.project.name as Locale,
  );
  await trigger("error").click();
  await expectShowing(pill, t.failedTitle, "error");
  await pill.hover();
  await page.clock.fastForward(NOTICE_MS * 3);
  await expectShowing(pill, t.failedTitle);
  // Off the pill: the timer runs again.
  await page.mouse.move(0, 0);
  await page.clock.fastForward(NOTICE_MS);
  await expectRest(pill);
});

test("a pointer left on the pill holds a notice only after it moves again", async ({
  page,
}, testInfo) => {
  const { t, pill, trigger } = await openGallery(
    page,
    testInfo.project.name as Locale,
  );
  // Two in a row; a click on the pill dismisses the first, and the
  // pointer stays where it clicked.
  await trigger("count").click();
  await trigger("count").click();
  await expectShowing(pill, fill(t.countTitle, { count: 1 }));
  await pill.click();
  await expectShowing(pill, fill(t.countTitle, { count: 2 }));
  await page.clock.fastForward(NOTICE_MS + 100);
  await expectRest(pill);

  // At rest under the resting pointer, a new notice arrives (pressed
  // without moving the pointer): it is not held.
  const press = () =>
    trigger("success").evaluate((button: HTMLElement) => button.click());
  await press();
  await expectShowing(pill, t.savedTitle);
  await page.clock.fastForward(NOTICE_MS + 100);
  await expectRest(pill);

  // A fresh move over it holds it; leaving lets it go.
  await press();
  await expectShowing(pill, t.savedTitle);
  const box = (await pill.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2 + 4, box.y + box.height / 2);
  await page.clock.fastForward(NOTICE_MS * 2);
  await expectShowing(pill, t.savedTitle);
  await page.mouse.move(0, 0);
  await page.clock.fastForward(NOTICE_MS);
  await expectRest(pill);
});

test("progress stays until it is updated to success, which then times out", async ({
  page,
}, testInfo) => {
  const { t, pill, trigger } = await openGallery(
    page,
    testInfo.project.name as Locale,
  );
  await stopTime(page);
  await trigger("sync").click();
  await expectShowing(pill, t.syncingTitle, "progress");
  // Progress does not time out (the demo finishes after 8 s).
  await page.clock.fastForward(NOTICE_MS + 1000);
  await expectShowing(pill, t.syncingTitle, "progress");
  // Updated in place: the same notice, now a success.
  await page.clock.fastForward(2500);
  await expectShowing(pill, t.syncedTitle, "success");
  await expect(pillNotice(pill)).toContainText(t.syncedDetail);
  await page.clock.fastForward(NOTICE_MS - 1000);
  await expectShowing(pill, t.syncedTitle);
  await page.clock.fastForward(1500);
  await expectRest(pill);
});

test("the action runs its callback and dismisses; a click beside it dismisses too", async ({
  page,
}, testInfo) => {
  const { t, pill, trigger } = await openGallery(
    page,
    testInfo.project.name as Locale,
  );
  const log = page.getByTestId("notify-log");
  await expect(log).toHaveCount(0);
  await trigger("success").click();
  await pill.getByTestId("notice-action").click();
  await expectRest(pill);
  await expect(log).toHaveAttribute("data-count", "1");
  // A click on the pill outside its action dismisses without running it.
  await trigger("success").click();
  await expectShowing(pill, t.savedTitle);
  await pill.click();
  await expectRest(pill);
  await expect(log).toHaveAttribute("data-count", "1");
  // The search stays where it was: the focus is on it, not lost.
  await expect(page.getByTestId("search-open")).toBeFocused();
});

test("ten rapid triggers appear one at a time, in order", async ({
  page,
}, testInfo) => {
  const { t, pill, trigger } = await openGallery(
    page,
    testInfo.project.name as Locale,
  );
  const count = trigger("count");
  for (let i = 0; i < 10; i += 1) await count.click();
  for (let i = 1; i <= 10; i += 1) {
    const title = fill(t.countTitle, { count: i });
    await expectShowing(pill, title);
    await expect(pillNotice(pill)).toHaveText(title);
    await page.clock.fastForward(NOTICE_MS + REST_MS);
  }
  await expectRest(pill);
});

test("a handle used after its notice timed out does nothing; after its page is gone it is said outside the shell", async ({
  page,
}, testInfo) => {
  const { t, pill, trigger } = await openGallery(
    page,
    testInfo.project.name as Locale,
  );
  // Timed out, then updated through its handle: nothing shows.
  await trigger("success").click();
  await expectShowing(pill, t.savedTitle);
  await page.clock.fastForward(NOTICE_MS + REST_MS);
  await expectRest(pill);
  await trigger("update").click();
  await page.clock.fastForward(REST_MS);
  await expectRest(pill);
  await expect(page.getByText(t.updatedTitle)).toHaveCount(0);

  // A sync started, then the page left (client-side navigation, so the
  // script keeps running): its views are gone, the root layout's provider
  // is not, and the update arrives in the bar outside the shell.
  await trigger("sync").click();
  await expectShowing(pill, t.syncingTitle, "progress");
  // A marker that only survives a client-side navigation.
  await page.evaluate(() => {
    (window as unknown as { stayed?: boolean }).stayed = true;
  });
  await page.getByTestId("gallery-page-frame-link").click();
  await expect(page).toHaveURL(/\/gallery\/page-frame/);
  await expect(page.getByTestId("search-pill")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as unknown as { stayed?: boolean }).stayed,
    ),
  ).toBe(true);
  await page.clock.fastForward(10_000);
  await expect(page).toHaveURL(/\/gallery\/page-frame/);
  await expect(
    page.getByTestId("bottom-notice").getByTestId("notice-title"),
  ).toHaveText(t.syncedTitle);
  // afterEach: no page errors.
});

test("Cmd/Ctrl+K and the magnifier open search while a notice shows", async ({
  page,
}, testInfo) => {
  const { t, pill, trigger } = await openGallery(
    page,
    testInfo.project.name as Locale,
  );
  const palette = page.getByTestId("command-palette");
  // At rest, a press on the pill opens it.
  await pill.click();
  await expect(palette).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);

  // A sync in progress (it finishes after 8 s; it shows either way).
  await trigger("sync").click();
  await expectShowing(pill, t.syncingTitle, "progress");
  await shortcutReady(page, "palette");
  await page.keyboard.press("ControlOrMeta+k");
  await expect(palette).toBeVisible();
  await expect(palette.getByRole("combobox")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);
  await expect(pill).toHaveAttribute("data-state", "notice");

  await page.getByTestId("search-open").click();
  await expect(palette).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);
  // Opening search left the notice alone.
  await expect(pill).toHaveAttribute("data-state", "notice");
});

test("a 200-character title stays on one line, cut, with no overflow", async ({
  page,
}, testInfo) => {
  const { t, pill, trigger } = await openGallery(
    page,
    testInfo.project.name as Locale,
  );
  expect([...t.longTitle]).toHaveLength(200);
  await trigger("long").click();
  await expectShowing(pill, t.longTitle.slice(0, 20));
  const title = pill.getByTestId("notice-title");
  await expect
    .poll(() =>
      title.evaluate((el) => ({
        cut: el.scrollWidth > el.clientWidth,
        lines: Math.round(
          el.getBoundingClientRect().height /
            parseFloat(getComputedStyle(el).lineHeight),
        ),
      })),
    )
    .toEqual({ cut: true, lines: 1 });
  // The pill stays inside its column and the window.
  const box = (await pill.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expectNoHorizontalOverflow(page);

  // The same on a phone, in the bottom bar.
  await page.setViewportSize({ width: 375, height: 812 });
  const bar = page.getByTestId("bottom-notice").getByTestId("notice-title");
  await expect(bar).toBeVisible();
  expect(await bar.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  );
  await expectNoHorizontalOverflow(page);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the notice is a bar at the bottom; the top bar does not change", async ({
    page,
  }, testInfo) => {
    const { t, pill, trigger } = await openGallery(
      page,
      testInfo.project.name as Locale,
    );
    const bottom = page.getByTestId("bottom-notice");
    const before = await pill.boundingBox();
    await trigger("success").click();
    const notice = bottom.getByTestId("notice");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(t.savedTitle);
    await expect(notice).toContainText(t.savedDetail);
    // At the bottom of the window, full width but for the margins.
    const box = (await notice.boundingBox())!;
    expect(box.y + box.height).toBeGreaterThan(812 - 40);
    expect(box.width).toBeGreaterThan(375 - 40);
    // The pill stays the search icon, the same size, in the same place.
    expect(await pill.boundingBox()).toEqual(before);
    await expect(pillNotice(pill)).toBeHidden();
    await expect(page.getByTestId("search-open")).toBeVisible();

    await bottom.getByTestId("notice-action").click();
    await expect(page.getByTestId("notify-log")).toHaveAttribute(
      "data-count",
      "1",
    );
    await expect(notice).toBeHidden();
    await expectNoHorizontalOverflow(page);
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the states switch without animation", async ({ page }, testInfo) => {
    const { t, pill, trigger } = await openGallery(
      page,
      testInfo.project.name as Locale,
    );
    await trigger("success").click();
    await expectShowing(pill, t.savedTitle);
    const motion = await pill.evaluate((root) =>
      [root, ...root.querySelectorAll("*")].map((el) => {
        const style = getComputedStyle(el);
        const seconds = (list: string) =>
          Math.max(...list.split(",").map((part) => parseFloat(part) || 0));
        return (
          seconds(style.transitionDuration) + seconds(style.animationDuration)
        );
      }),
    );
    expect(Math.max(...motion)).toBe(0);
    // Back to search at once when it is dismissed.
    await pill.click();
    await expectRest(pill);
    expect(
      await pill.evaluate((el) => el.getAnimations({ subtree: true }).length),
    ).toBe(0);
  });
});

test.describe("in the real top bar", () => {
  /** Holds the next project switch; release() answers it with a 500. */
  async function holdSwitch(page: Page) {
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/v1/workspaces/*/active-project", async (route) => {
      await released;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "internal", message: "down" } }),
      });
    });
    return release;
  }

  async function createProject(page: Page, workspaceId: string, name: string) {
    const response = await page.request.post(
      `/v1/workspaces/${workspaceId}/projects`,
      { headers: { origin: ORIGIN }, data: { name } },
    );
    expect(response.status(), await response.text()).toBe(200);
  }

  test("a project switch refused after its popover closed is announced in the pill", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = shellText(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    await createProject(page, workspaceId, "Marketing");
    await gotoReady(page, `/workspaces/${workspaceId}`);
    const pill = page.getByTestId("search-pill");
    await expect(pill).toHaveAttribute("data-state", "rest");
    await expect(pill).toBeVisible();

    const release = await holdSwitch(page);
    await page.getByTestId("workspace-switcher").click();
    const popover = page.getByTestId("workspace-switcher-popover");
    await popover.getByRole("button", { name: "Marketing" }).click();
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);
    release();

    const title = fill(t.projectNotSwitched, { project: "Marketing" });
    await expect(pill).toHaveAttribute("data-state", "notice");
    await expect(pill).toHaveAttribute("data-kind", "error");
    await expect(pill.getByTestId("notice")).toHaveText(title);
    // Announced assertively.
    await expect(page.getByTestId("notice-announcer-assertive")).toHaveText(
      title,
    );
    // Search still opens, by key and by the magnifier. The focus rests in
    // the pill, which holds the notice meanwhile (as hover does).
    await page.getByTestId("search-open").focus();
    const palette = page.getByTestId("command-palette");
    await shortcutReady(page, "palette");
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);
    await page.getByTestId("search-open").click();
    await expect(palette).toBeVisible();
    await page.keyboard.press("Escape");
    // The reason is still shown where it happened, on the next open.
    await page.getByTestId("workspace-switcher").click();
    await expect(popover.getByRole("alert")).toHaveText(t.projectSwitchFailed);
  });

  test("signing out takes the session's notices along: none on the sign-in page, not even a late one", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = shellText(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    await createProject(page, workspaceId, "Marketing");
    await gotoReady(page, `/workspaces/${workspaceId}`);
    const pill = page.getByTestId("search-pill");
    const popover = page.getByTestId("workspace-switcher-popover");
    const refused = fill(t.projectNotSwitched, { project: "Marketing" });

    // A notice showing at sign-out.
    const first = await holdSwitch(page);
    await page.getByTestId("workspace-switcher").click();
    await popover.getByRole("button", { name: "Marketing" }).click();
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);
    first();
    await expect(pill.getByTestId("notice")).toHaveText(refused);

    // And a request still under way, answered after sign-out.
    const late = await holdSwitch(page);
    await page.getByTestId("workspace-switcher").click();
    await popover.getByRole("button", { name: "Marketing" }).click();
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);

    await page.getByTestId("account-menu").click();
    await page
      .getByTestId("account-menu-popover")
      .getByRole("button", { name: t.account.signOut })
      .click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId("bottom-notice")).toHaveCount(0);
    // Watch the whole time, not one moment: no bar may appear at all.
    await page.evaluate(() => {
      const w = window as unknown as { noticeSeen: boolean };
      w.noticeSeen = false;
      new MutationObserver(() => {
        if (document.querySelector('[data-testid="bottom-notice"]'))
          w.noticeSeen = true;
      }).observe(document.body, { childList: true, subtree: true });
    });
    const answered = page.waitForResponse("**/v1/workspaces/*/active-project");
    late();
    // The late answer arrives and is handled (the same hold raised the
    // notice above while signed in); for well past the handler it says
    // nothing here.
    await answered;
    await page.evaluate(
      () => new Promise((resolve) => setTimeout(resolve, 1000)),
    );
    expect(
      await page.evaluate(
        () => (window as unknown as { noticeSeen: boolean }).noticeSeen,
      ),
    ).toBe(false);
    await expect(page.getByTestId("bottom-notice")).toHaveCount(0);
    await expect(page.getByText("Marketing")).toHaveCount(0);
  });

  test.describe("at 768 px with the full menu", () => {
    test.use({ viewport: { width: 768, height: 1024 } });

    test("the round search button has its room beside the areas", async ({
      page,
    }, testInfo) => {
      const locale = testInfo.project.name as Locale;
      const { workspaceId } = await startWorkspace(page, locale);
      await gotoReady(page, `/workspaces/${workspaceId}`);
      await expect(page.getByTestId("shell")).toHaveAttribute(
        "data-menu",
        "full",
      );
      const areas = (await page.getByTestId("area-switcher").boundingBox())!;
      const pill = (await page.getByTestId("search-pill").boundingBox())!;
      const bell = (await page.getByTestId("bell").boundingBox())!;
      expect(pill.width).toBe(40);
      expect(pill.x).toBeGreaterThanOrEqual(areas.x + areas.width);
      expect(pill.x + pill.width).toBeLessThanOrEqual(bell.x);
      await expectNoHorizontalOverflow(page);
    });
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("the refusal is a bar at the bottom and the top bar does not change", async ({
      page,
    }, testInfo) => {
      const locale = testInfo.project.name as Locale;
      const t = shellText(locale);
      const { workspaceId } = await startWorkspace(page, locale);
      await createProject(page, workspaceId, "Marketing");
      await gotoReady(page, `/workspaces/${workspaceId}`);
      // The Overview streams in after its skeleton (loading.tsx): the
      // "before" picture is taken once it is there (its New dashboard:
      // the skeleton has an h1 too).
      await expect(
        page
          .getByTestId("content")
          .getByTestId("new-dashboard")
          .filter({ visible: true }),
      ).toBeVisible();
      const pill = page.getByTestId("search-pill");
      await expect(pill).toBeVisible();
      // The top bar's first row (menu button, logo, search, bell, account).
      const row = async () => {
        const box = (await pill.boundingBox())!;
        return page.screenshot({
          animations: "disabled",
          clip: { x: 0, y: 0, width: 375, height: box.y + box.height + 4 },
        });
      };
      // Settled: the Overview streams in after its skeleton, and the
      // first picture is the one that no longer changes.
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      let before = await row();
      for (let tries = 0; tries < 20; tries += 1) {
        await page.waitForTimeout(100);
        const again = await row();
        if (again.equals(before)) break;
        before = again;
      }

      const release = await holdSwitch(page);
      await page.getByTestId("menu-button").click();
      const drawer = page.locator('[data-slot="drawer"]');
      await drawer.getByTestId("workspace-switcher").click();
      const popover = page.getByTestId("workspace-switcher-popover");
      await popover.getByRole("button", { name: "Marketing" }).click();
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
      release();
      // No focus ring in the comparison (the drawer gave the focus back).
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());

      const bar = page.getByTestId("bottom-notice").getByTestId("notice");
      await expect(bar).toBeVisible();
      await expect(bar).toContainText(
        fill(t.projectNotSwitched, { project: "Marketing" }),
      );
      await expect(pill).toHaveAttribute("data-state", "notice");
      const after = await row();
      // The same picture, give or take a re-rendered strip (#1312): in CI,
      // with the Overview behind, a narrow strip inside the round search
      // button is drawn again after the drawer closes, deterministically
      // and in a place that depends on the language. Measured on the
      // 375 x 60 picture: de, x 231-239, 32 pixels differ, 31 of them by
      // 1-14 levels and 1 by 25; en, x 221-224, 17 pixels by 1-2 levels.
      // Counted here: pixels more than 16 levels off in a channel; seen at
      // most 1, allowed NOISE_PIXELS. A moved control, the pill's colour,
      // a focus ring or a badge changes far more.
      const changed = await changedPixels(page, before, after);
      // PROBE (#1312, temporary): both pictures, the strict count and what
      // lies over the strip, uploaded from CI by failing on any change.
      const strict = await changedPixels(page, before, after, 0);
      const layers = await page.evaluate(() => {
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>("body *")) {
          const r = el.getBoundingClientRect();
          if (r.bottom < 0 || r.top > 64 || r.right < 200 || r.left > 260)
            continue;
          if (r.width === 0 || r.height === 0) continue;
          const cs = getComputedStyle(el);
          const anims = el
            .getAnimations()
            .map(
              (a) =>
                `${(a as CSSAnimation).animationName ?? "?"}:${a.playState}`,
            );
          out.push(
            [
              el.tagName,
              el.getAttribute("data-slot") ??
                el.getAttribute("data-testid") ??
                "",
              `${r.x.toFixed(2)},${r.y.toFixed(2)},${r.width.toFixed(2)}x${r.height.toFixed(2)}`,
              cs.transform,
              cs.translate,
              cs.scale,
              cs.opacity,
              cs.willChange,
              cs.filter,
              cs.backdropFilter,
              cs.visibility,
              anims.join(";"),
              (el.textContent ?? "").slice(0, 40),
            ].join(" | "),
          );
        }
        return out;
      });
      await testInfo.attach("probe-1312.txt", {
        body: `${locale} changed16=${changed} strict=${strict}\n${layers.join("\n")}`,
        contentType: "text/plain",
      });
      await testInfo.attach("probe-before", {
        body: before,
        contentType: "image/png",
      });
      await testInfo.attach("probe-after", {
        body: after,
        contentType: "image/png",
      });
      expect(strict, "probe #1312: any changed pixel").toBe(0);
      if (changed > 0) {
        await testInfo.attach("top-bar-before", {
          body: before,
          contentType: "image/png",
        });
        await testInfo.attach("top-bar-after", {
          body: after,
          contentType: "image/png",
        });
      }
      expect(changed).toBeLessThanOrEqual(NOISE_PIXELS);
      await expectNoHorizontalOverflow(page);
    });
  });
});

/**
 * Pixels of the top bar's picture that may be more than 16 levels off
 * (#1312): the most seen in CI (1) and one more.
 */
const NOISE_PIXELS = 2;

/**
 * How many pixels of two same-sized PNGs differ by more than `tolerance`
 * levels in a channel (a different size counts every pixel), decoded in
 * a blank page of the same browser.
 */
async function changedPixels(
  page: Page,
  a: Buffer,
  b: Buffer,
  tolerance = 16,
): Promise<number> {
  const blank = await page.context().newPage();
  try {
    return await blank.evaluate(
      async ([first, second, most]) => {
        const read = async (base64: string) => {
          const image = new Image();
          image.src = `data:image/png;base64,${base64}`;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext("2d")!;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        };
        const [p, q] = await Promise.all([read(first), read(second)]);
        if (p.length !== q.length) return Math.max(p.length, q.length) / 4;
        let count = 0;
        for (let i = 0; i < p.length; i += 4)
          if (
            Math.abs(p[i]! - q[i]!) > most ||
            Math.abs(p[i + 1]! - q[i + 1]!) > most ||
            Math.abs(p[i + 2]! - q[i + 2]!) > most
          )
            count += 1;
        return count;
      },
      [a.toString("base64"), b.toString("base64"), tolerance] as const,
    );
  } finally {
    await blank.close();
  }
}

test.describe("outside the shell", () => {
  const deployText = (locale: Locale) => shellText(locale).deployNotice;
  const commonText = (locale: Locale) =>
    (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;

  /** /gallery/outside-shell in the test's language, on Playwright's clock. */
  async function openOutsideShell(page: Page, locale: Locale) {
    await page.clock.install();
    const waiting = page.getByTestId("deploy-notice-waiting");
    await gotoReady(page, `/gallery/outside-shell?locale=${locale}`, waiting);
    return { waiting, bar: page.getByTestId("bottom-notice") };
  }

  test('on /gallery/outside-shell the waiting notice stays past NOTICE_MS and "Reload now" asks while a field is dirty', async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = deployText(locale);
    const c = commonText(locale);
    const { waiting, bar } = await openOutsideShell(page, locale);
    // No notice, no element: the page has no bar at all.
    await expect(bar).toHaveCount(0);

    await waiting.click();
    await expect(bar).toBeVisible();
    const notice = bar.getByTestId("notice");
    await expect(notice).toHaveAttribute("data-state", "notice");
    await expect(notice).toHaveAttribute("data-kind", "info");
    await expect(bar.getByTestId("notice-title")).toHaveText(t.waiting);
    await expect(bar.getByTestId("notice-action")).toHaveText(t.reloadNow);
    // Read out politely, as in the shell.
    await expect(page.getByTestId("notice-announcer-polite")).toHaveText(
      t.waiting,
    );

    // Sticky: it outlasts a notice's time by far.
    await page.clock.fastForward(NOTICE_MS * 3);
    await expect(bar.getByTestId("notice-title")).toHaveText(t.waiting);

    // Unsaved work: "Reload now" asks; "Stay" keeps the page and the
    // notice comes back.
    const notes = page.getByTestId("outside-shell-notes");
    await notes.fill("half a thought");
    await bar.getByTestId("notice-action").click();
    const question = page.getByRole("alertdialog");
    await expect(question).toBeVisible();
    await question.getByRole("button", { name: c.stay }).click();
    await expect(question).toHaveCount(0);
    await expect(notes).toHaveValue("half a thought");
    await page.clock.fastForward(REST_MS);
    await expect(bar.getByTestId("notice-title")).toHaveText(t.waiting);

    // "Leave": the page reloads, without the browser's own question.
    await page.evaluate(() => {
      (window as unknown as { stayed?: boolean }).stayed = true;
    });
    await bar.getByTestId("notice-action").click();
    // The reload is a new document: wait for it to load before reading it.
    const reloaded = page.waitForEvent("load");
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: c.leave })
      .click();
    await reloaded;
    await hydrated(page.getByTestId("deploy-notice-waiting"));
    expect(
      await page.evaluate(
        () => (window as unknown as { stayed?: boolean }).stayed,
      ),
    ).toBeUndefined();
    await expect(page.getByTestId("outside-shell-notes")).toHaveValue("");
    await expect(page.getByTestId("bottom-notice")).toHaveCount(0);
  });

  test.describe("at 1,280 px", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("inside the shell at 1,280 px the same notice is in the search pill and no bottom bar exists", async ({
      page,
    }, testInfo) => {
      const locale = testInfo.project.name as Locale;
      const t = deployText(locale);
      const { workspaceId } = await startWorkspace(page, locale);
      const { waiting, bar } = await openOutsideShell(page, locale);
      await waiting.click();
      await expect(bar).toBeVisible();
      // At this width too, outside the shell: the bar at the bottom.
      await expect(bar.getByTestId("notice-title")).toHaveText(t.waiting);

      // Into the shell without a page load (the notice lives in the root
      // layout's provider, which a client-side navigation keeps).
      await page.evaluate((path) => {
        (
          window as unknown as { next: { router: { push(p: string): void } } }
        ).next.router.push(path);
      }, `/workspaces/${workspaceId}`);
      await expect(page.getByTestId("shell")).toBeVisible();
      const pill = page.getByTestId("search-pill");
      await expect(pill).toHaveAttribute("data-state", "notice");
      await expect(pill).toHaveAttribute("data-kind", "info");
      await expect(pill.getByTestId("notice-title")).toHaveText(t.waiting);
      await expect(pill.getByTestId("notice-action")).toHaveText(t.reloadNow);
      // Only the shell's own bar is in the page, hidden at this width:
      // OutsideShellNotices draws nothing while the shell is mounted.
      await expect(page.getByTestId("bottom-notice")).toHaveCount(1);
      await expect(page.getByTestId("bottom-notice")).toBeHidden();
      await expect(page.getByTestId("notice-announcer-polite")).toHaveCount(1);
      await page.clock.fastForward(NOTICE_MS * 3);
      await expect(pill).toHaveAttribute("data-state", "notice");
    });
  });
});
