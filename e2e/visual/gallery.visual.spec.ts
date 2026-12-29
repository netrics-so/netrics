import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { galleryDe } from "../../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../../apps/web/src/messages/gallery/en.ts";
import { hydrated } from "../support/hydrated.ts";
import {
  expectLayerOpen,
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
  forEachSectionVariant,
  interleavedVariants,
  PAGE_VARIANT_OTHER_ENGINES,
  snap,
  useSize,
  type Variant,
} from "./variants.ts";

/**
 * The per-test limit of the whole-gallery tests (galleryTest), the same in
 * every engine (the default is 120 s). Each opens the whole gallery and
 * runs axe on it, one to four minutes on a busy CI runner (WebKit the
 * slowest, about 230 s with three workers); 10 minutes keeps at least
 * twice the slowest run, and a hung test still fails well inside the
 * job's limit. The page frame and editor frame tests take seconds and
 * keep the config's limit (the page frame tripled in WebKit).
 */
const GALLERY_TIMEOUT_MS = 600_000;

/** Gallery sections snapped as they render (the tooltip separately, open). */
const SECTIONS = [
  "tokens",
  "buttons",
  "icon-buttons",
  "status-chips",
  "kbd",
  "banners",
  "tabs",
  "stat-tiles",
  "cards",
  "split-pane",
  "empty-state",
  "skeleton",
  "spinner",
  "avatars",
  "icons",
  "form",
  "command",
  "wizard",
  "wizard-embedded",
  "form-steps",
  "tables",
  "page-state",
  "editable-grid",
  "media-cards",
  "progress",
  "color-field",
  "entry",
  "editor-parts",
  "inspector",
  "inspector-controls",
  "inline-message",
] as const;

/**
 * Sections snapped in forEachSectionVariant's variants only (not wide):
 * those added from the Build area on. Axe and the overflow check still
 * cover them at every size.
 */
const WITHOUT_WIDE: ReadonlySet<(typeof SECTIONS)[number]> = new Set([
  "media-cards",
  "progress",
  "color-field",
  "entry",
  "editor-parts",
  "inspector",
  "inspector-controls",
  "inline-message",
]);
const SECTION_VARIANTS = (() => {
  const ids = new Set<string>();
  forEachSectionVariant((v) => ids.add(v.id));
  return ids;
})();
const snappedIn = (section: (typeof SECTIONS)[number], v: Variant) =>
  !WITHOUT_WIDE.has(section) || SECTION_VARIANTS.has(v.id);

/**
 * Layers opened from the gallery after the sections (name, trigger's
 * test id, the layer's selector), each snapped open.
 */
const LAYER_STEPS = [
  ["flyout", "gallery-layers-edit", '[data-slot="flyout"]'],
  ["modal", "gallery-layers-confirm", '[data-slot="modal"]'],
  ["modal-long", "gallery-layers-long", '[data-slot="modal"]'],
  ["menu", "gallery-layers-menu", '[data-slot="dropdown-menu-content"]'],
  ["popover", "gallery-layers-popover", '[data-slot="popover-content"]'],
  ["drawer", "gallery-drawer-open", '[data-slot="drawer"]'],
] as const;

/** Snapped after the sections, each in its open or focused state. */
const LAYERS = [
  "tooltip",
  "disabled-reason-open",
  "select-open",
  "combobox-open",
  "combobox-async-open",
  ...LAYER_STEPS.map(([name]) => name),
];

/**
 * NETRICS_VISUAL_SECTIONS=split-pane,cards: a local run that snaps and
 * checks only these sections and layers (ids as in SECTIONS and LAYERS),
 * with the final axe run on those sections only, and the page frame only
 * when "page-frame" is listed; the 320 px overflow check still covers the
 * whole page; "entry-frame" picks the entry frame's page. An unknown id fails the run. Unset: everything. global-setup.ts refuses
 * it in CI, so CI never skips a section.
 */
const ONLY = (() => {
  const value = process.env.NETRICS_VISUAL_SECTIONS;
  if (value === undefined) return null;
  const names = value
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const known = new Set<string>([
    ...SECTIONS,
    ...LAYERS,
    "page-frame",
    "editor-frame",
    "entry-frame",
    "stage-frame",
  ]);
  const unknown = names.filter((name) => !known.has(name));
  if (names.length === 0 || unknown.length > 0)
    throw new Error(
      `NETRICS_VISUAL_SECTIONS: unknown section(s) "${unknown.join(", ") || value}"; known: ${[...known].join(", ")}.`,
    );
  return new Set(names);
})();
const wanted = (name: string) =>
  !ONLY ||
  ONLY.has(name) ||
  // The disabled reason's open tooltip belongs to the buttons section.
  (name === "disabled-reason-open" && ONLY.has("buttons"));

/**
 * A gallery section snapped on a whole device pixel (#1100). The sections
 * stack on one long page and many are a fractional number of pixels high
 * (Tables 2111.125 px), so every section below one sits at a sub-pixel
 * offset that changes whenever a section above grows: its text and edges
 * then render a pixel apart and its baseline fails although it did not
 * change. Here the section is moved up or down by that fraction alone
 * (`position: relative`, which moves nothing around it) for the snapshot,
 * so its picture depends on the section only, then put back.
 */
async function snapSection(
  page: Page,
  name: string,
  v: Variant,
  section: Locator,
): Promise<void> {
  await alignSection(section);
  try {
    await snap(page, name, v, section);
  } finally {
    await unalignSection(section);
  }
}

/** Puts `section`'s top on a whole device pixel of the page (see snapSection). */
async function alignSection(section: Locator): Promise<void> {
  await section.evaluate((element: HTMLElement) => {
    element.style.removeProperty("top");
    const top = element.getBoundingClientRect().top + window.scrollY;
    const ratio = window.devicePixelRatio;
    const shift = (Math.round(top * ratio) - top * ratio) / ratio;
    element.style.position = "relative";
    element.style.top = `${shift}px`;
  });
}

async function unalignSection(section: Locator): Promise<void> {
  await section.evaluate((element: HTMLElement) => {
    element.style.removeProperty("position");
    element.style.removeProperty("top");
  });
}

/**
 * The gallery (/gallery) in every size, language and theme: each section
 * against its baseline, axe, and no sideways scrolling at 320 px. No
 * session and no cookies: ?theme and ?locale decide the look.
 */
function galleryTest(v: Variant): void {
  test(`gallery ${v.id}`, async ({ page, context }, testInfo) => {
    test.setTimeout(GALLERY_TIMEOUT_MS);
    const text = (v.locale === "de" ? galleryDe : galleryEn).gallery;
    await useSize(page, v);
    const response = await page.goto(
      `/gallery?theme=${v.theme}&locale=${v.locale}`,
    );
    // Served as is: no sign-in redirect, no session needed.
    expect(response?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe("/gallery");
    expect(await context.cookies()).toEqual([]);
    await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
    await expect(page.locator("html")).toHaveAttribute("lang", v.locale);
    // CSS locators and count or attribute waits throughout: in the
    // container's Firefox, role queries and visibility checks crashed the
    // page (expectLayerOpen).
    // The gallery's own <h1> (the wizard example has one of its own).
    await expect(page.locator("main > header > h1")).toHaveText(text.title);

    // Client-side state the snapshots depend on: the sample avatar picture
    // has loaded, and each tab list's edge fade matches its scroll state
    // (the Tabs section's, its link tabs' and the split panes' stacked ones).
    const pictures = page.getByTestId("gallery-avatars").locator("img");
    await expect(pictures).toHaveCount(2);
    for (const picture of await pictures.all())
      await expect
        .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete))
        .toBe(true);
    const tabLists = page.locator(
      '[data-slot="tabs-list"], [data-slot="link-tabs-list"], [data-slot="scroll-row"]',
    );
    await expect
      .poll(() =>
        tabLists.evaluateAll(
          (lists) =>
            // The Tabs section's list at least, as before.
            lists.some((list) =>
              list.closest('[data-testid="gallery-tabs"]'),
            ) &&
            lists.every((list) => {
              const start = list.scrollLeft > 1;
              const end =
                list.scrollWidth - list.clientWidth - list.scrollLeft > 1;
              return (
                start === list.hasAttribute("data-fade-start") &&
                end === list.hasAttribute("data-fade-end")
              );
            }),
        ),
      )
      .toBe(true);

    // The entry section's "shown" password field, pressed: a click
    // event alone, so no pointer hovers it and opens its tooltip.
    if (wanted("entry")) {
      const shown = page
        .getByTestId("gallery-password-shown")
        .locator('[data-slot="password-reveal"] button');
      await hydrated(shown);
      await shown.dispatchEvent("click");
      await expect(shown).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.getByTestId("gallery-password-shown").locator("input"),
      ).toHaveAttribute("type", "text");
    }

    // The editor parts: the "dragging over" file drop has had its
    // dragenter (sent after hydration), and every device frame has
    // measured its screen (its bezel is drawn from the screen's size).
    if (wanted("editor-parts")) {
      await expect(
        page
          .getByTestId("gallery-file-drop-dragging")
          .locator('xpath=ancestor::*[@data-slot="file-drop-zone"]'),
      ).toHaveAttribute("data-dragging", "");
      await expect
        .poll(() =>
          page
            .getByTestId("gallery-editor-parts")
            .locator('[data-slot="device-frame"]')
            .evaluateAll((frames) =>
              frames.every(
                (frame) =>
                  (frame as HTMLElement).style.getPropertyValue(
                    "--device-short",
                  ) !== "",
              ),
            ),
        )
        .toBe(true);
    }

    for (const section of SECTIONS.filter(
      (name) => wanted(name) && snappedIn(name, v),
    ))
      await snapSection(
        page,
        section,
        v,
        page.getByTestId(`gallery-${section}`),
      );

    // Progress bars in one column keep one track whatever their value
    // text: a percent, a tick and a percent, a long text ("Keine Daten")
    // and none at all (Goals' Progress column): the same length (and, in
    // a table, the same place). A bar is 12 rem wide where its column
    // sizes to its content; a short text sits beside the track from 10
    // rem of the bar's width and under it below (a phone's narrow cell).
    if (wanted("progress"))
      for (const [group, size, place] of [
        ["gallery-progress-values", "default", false],
        ["gallery-progress-table", "small", true],
        ["gallery-progress-data-table", "small", true],
      ] as const) {
        const bars = await page
          .getByTestId(group)
          .locator(`[data-slot="progress-bar"][data-size="${size}"]`)
          .evaluateAll((elements) => {
            const rem = parseFloat(
              getComputedStyle(document.documentElement).fontSize,
            );
            return (
              elements
                .map((bar) => {
                  const track = bar
                    .querySelector('[data-slot="progress-bar-track"]')!
                    .getBoundingClientRect();
                  const text = bar.hasAttribute("data-long")
                    ? null
                    : bar
                        .querySelector('[data-slot="progress-bar-value"]')
                        ?.getBoundingClientRect();
                  const width = bar
                    .querySelector('[data-slot="progress-bar-grid"]')!
                    .getBoundingClientRect().width;
                  return {
                    x: track.x,
                    width: track.width,
                    under: text ? text.top >= track.bottom - 0.5 : null,
                    narrow: width < 10 * rem,
                  };
                })
                // A DataTable draws a cell twice, one copy hidden.
                .filter((bar) => bar.width > 2)
            );
          });
        const spread = (values: number[]) =>
          Math.max(...values) - Math.min(...values);
        expect(bars.length, group).toBeGreaterThan(3);
        expect(spread(bars.map((b) => b.width)), group).toBeLessThan(0.5);
        if (place)
          expect(spread(bars.map((b) => b.x)), group).toBeLessThan(0.5);
        // One layout for the whole column, and the right one for its width.
        expect(new Set(bars.map((b) => b.narrow)).size, group).toBe(1);
        for (const bar of bars)
          if (bar.under !== null) expect(bar.under, group).toBe(bar.narrow);
        // A DataTable column (content width) never drops the slot.
        if (group === "gallery-progress-data-table")
          expect(bars[0]!.narrow, group).toBe(false);
      }

    // The tables' loading example shimmers without end: once it is
    // snapped, stop it. Its endless repaints on the long 1920 px page
    // made WebKit's web process (WPE, in the container) hang in a later
    // step, more often on a busy machine.
    // The same for the card grid's loading example.
    for (const id of ["gallery-table-loading", "gallery-card-grid-loading"])
      await page.getByTestId(id).evaluate((element) => {
        for (const bone of element.querySelectorAll<HTMLElement>(
          '[data-slot="skeleton"]',
        ))
          bone.style.animation = "none";
      });

    // The tooltip opens on keyboard focus (and shows its Kbd).
    if (wanted("tooltip")) {
      await page.getByTestId("gallery-tooltip-trigger").focus();
      await expectLayerOpen(page.locator('[data-slot="tooltip-content"]'));
      await snapSection(
        page,
        "tooltip",
        v,
        page.getByTestId("gallery-tooltip"),
      );
      await page.getByTestId("gallery-tooltip-trigger").blur();
    }

    // A control disabled with a reason shows it on keyboard focus: once
    // per theme and language, laptop, Chromium (the reason's tooltip).
    // Part of the buttons section under NETRICS_VISUAL_SECTIONS.
    if (
      wanted("disabled-reason-open") &&
      testInfo.project.name === "chromium" &&
      v.size.name === "laptop"
    ) {
      const reasoned = page.getByTestId("gallery-disabled-reason-button");
      await reasoned.focus();
      const reason = page.locator('[data-slot="tooltip-content"]');
      await expectLayerOpen(reason);
      await snap(page, "disabled-reason-open", v, reason);
      await reasoned.blur();
      await expect(reason).toHaveCount(0);
    }

    if (wanted("select-open")) {
      // The Select opens by keyboard, over the page (a portal), with its
      // options scrolling inside; Escape closes it and focus returns.
      const zone = page
        .getByTestId("gallery-select-open")
        .locator('[data-slot="select-trigger"]');
      // Section at the top of the viewport, so the popup opens downwards.
      await page
        .getByTestId("gallery-select-open")
        .evaluate((section) => section.scrollIntoView({ block: "start" }));
      // On a whole pixel before it opens (snapSection), so the popup is
      // placed against the moved trigger.
      await alignSection(page.getByTestId("gallery-select-open"));
      await zone.evaluate((el: HTMLElement) =>
        el.focus({ preventScroll: true }),
      );
      await page.keyboard.press("Enter");
      const popup = page.locator('[data-slot="select-content"][data-open]');
      await expectLayerOpen(popup);
      await snap(
        page,
        "select-open",
        v,
        page.getByTestId("gallery-select-open"),
      );
      await expectNoA11yViolations(page);
      await page.keyboard.press("Escape");
      await expect(popup).toHaveCount(0);
      await expect(zone).toBeFocused();
      await zone.blur();
      await unalignSection(page.getByTestId("gallery-select-open"));
    }

    if (wanted("combobox-open")) {
      // The searchable Select opens by keyboard with the focus in its
      // search field; a search leaves the two datasets of one name, told
      // apart by their source. Escape closes it and focus returns.
      // The page goes back to where it was afterwards: the layers below
      // are snapped over the same part of the page as before.
      const scrolled = await page.evaluate(() => window.scrollY);
      const section = page.getByTestId("gallery-combobox-open");
      const zone = section.locator('[data-slot="combobox-trigger"]').first();
      await section.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await alignSection(section);
      await zone.evaluate((el: HTMLElement) =>
        el.focus({ preventScroll: true }),
      );
      await page.keyboard.press("Enter");
      const popup = page.locator('[data-slot="combobox-content"][data-open]');
      await expectLayerOpen(popup);
      const search = popup.locator('[data-slot="combobox-search"]');
      await expect(search).toBeFocused();
      await search.fill(text.form.searchable.visitors);
      await expect(popup.locator('[data-slot="combobox-item"]')).toHaveCount(2);
      await snap(page, "combobox-open", v, section);
      await expectNoA11yViolations(page);
      await page.keyboard.press("Escape");
      await expect(popup).toHaveCount(0);
      await expect(zone).toBeFocused();
      await zone.blur();
      await unalignSection(section);
      await page.evaluate((y) => window.scrollTo(0, y), scrolled);
    }

    // The Combobox with a caller's search (5,000 stores on a pretend
    // server), open with a search's first page, its count, the typed text
    // offered and "Show 100 more": once per theme and language, laptop,
    // Chromium (4 images; the stage's allowance).
    if (
      wanted("combobox-async-open") &&
      testInfo.project.name === "chromium" &&
      v.size.name === "laptop"
    ) {
      const remote = text.form.remote;
      const scrolled = await page.evaluate(() => window.scrollY);
      const section = page.getByTestId("gallery-combobox-async-open");
      const zone = section.locator('[data-slot="combobox-trigger"]');
      await section.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await alignSection(section);
      await zone.evaluate((el: HTMLElement) =>
        el.focus({ preventScroll: true }),
      );
      await page.keyboard.press("Enter");
      const popup = page.locator('[data-slot="combobox-content"][data-open]');
      await expectLayerOpen(popup);
      const search = popup.locator('[data-slot="combobox-search"]');
      await expect(search).toBeFocused();
      await search.fill("12");
      // Searched: 199 stores, the first 100 shown, the typed text last.
      await expect(popup.locator('[data-slot="combobox-status"]')).toHaveText(
        v.locale === "de" ? "100 von 199 Filialen" : "100 of 199 stores",
      );
      await expect(popup.locator('[data-slot="combobox-item"]')).toHaveCount(
        101,
      );
      await expect(popup.locator('[data-slot="combobox-more"]')).toHaveText(
        remote.more,
      );
      await snap(page, "combobox-async-open", v, section);
      await expectNoA11yViolations(page);
      await page.keyboard.press("Escape");
      await expect(popup).toHaveCount(0);
      await expect(zone).toBeFocused();
      await zone.blur();
      await unalignSection(section);
      await page.evaluate((y) => window.scrollTo(0, y), scrolled);
    }

    // Each layer open (flyout, modals, menu, popover): the layer itself
    // against its baseline, axe with it open, then Escape closes it and
    // the focus is back on its trigger. CSS and test-id locators only (see
    // the Firefox note below).
    for (const [name, trigger, selector] of LAYER_STEPS) {
      if (!wanted(name)) continue;
      const opener = page.getByTestId(trigger);
      await opener.click();
      const layer = page.locator(selector);
      await expectLayerOpen(layer);
      await snap(page, name, v, layer);
      // Not with the drawer open: axe hung in WebKit there (the shell's
      // phone drawer is checked by axe in shell.visual.spec.ts). Behind
      // the open layer the page is inert (#1399): what is inert is left
      // out (a scrolled region there holds nothing focusable on purpose)
      // and every rule runs on the layer; the page is checked with the
      // layers closed at the end.
      if (name !== "drawer") await expectNoA11yViolations(page, ["[inert]"]);
      await page.keyboard.press("Escape");
      await expect(layer).toHaveCount(0);
      await expect(opener).toBeFocused();
      await opener.blur();
    }

    // Behaviour of the choice controls, once (after the snapshots, which
    // they change): a click on the control or on its text toggles exactly
    // once (the row is a <label> around Base UI's span and hidden input),
    // and the arrow keys move a segmented control's choice. CSS locators,
    // not getByRole: in this page Firefox's content process crashed after
    // Playwright's role queries (reproducible, only in the container).
    if (v.id === "wide-en-light" && wanted("form")) {
      const form = page.getByTestId("gallery-form");
      const row = (slot: string, label: string) =>
        form
          .locator(`[data-slot="${slot}-field"]`, {
            has: page.getByText(label, { exact: true }),
          })
          .first();

      const pause = row("switch", text.form.pause);
      const toggle = pause.locator('[role="switch"]');
      await expect(toggle).toHaveAttribute("aria-checked", "false");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await pause.getByText(text.form.pause, { exact: true }).click();
      await expect(toggle).toHaveAttribute("aria-checked", "false");

      const weekly = row("checkbox", text.form.weekly);
      const box = weekly.locator('[role="checkbox"]');
      await expect(box).toHaveAttribute("aria-checked", "false");
      await box.click();
      await expect(box).toHaveAttribute("aria-checked", "true");
      await weekly.getByText(text.form.weekly, { exact: true }).click();
      await expect(box).toHaveAttribute("aria-checked", "false");

      const checked = form
        .locator('[data-slot="segmented-control"]')
        .first()
        .locator('[role="radio"][aria-checked="true"]');
      await expect(checked).toHaveText(text.form.every15);
      await checked.focus();
      await page.keyboard.press("ArrowRight");
      await expect(checked).toHaveText(text.form.hourly);
      await expect(checked).toBeFocused();
      await page.keyboard.press("ArrowLeft");
      await expect(checked).toHaveText(text.form.every15);

      // The secret fields in this engine (#1124): masked text, never a
      // password field (the engines here all have the mask); the toggle
      // shows the value and hides it again.
      for (const slot of ["secret-input", "secret-textarea"]) {
        const field = form.locator(`[data-slot="${slot}"]`).last();
        const control = field.locator("input, textarea");
        const reveal = field.locator('[data-slot="secret-reveal"] button');
        await expect(control).toHaveCSS("-webkit-text-security", "disc");
        await expect(control).not.toHaveAttribute("type", "password");
        await expect(control).toHaveAttribute("autocomplete", "off");
        await expect(reveal).toHaveAttribute("aria-pressed", "false");
        await reveal.click();
        await expect(reveal).toHaveAttribute("aria-pressed", "true");
        await expect(control).toHaveCSS("-webkit-text-security", "none");
        await reveal.click();
        await expect(reveal).toHaveAttribute("aria-pressed", "false");
        await expect(control).toHaveCSS("-webkit-text-security", "disc");
      }
    }

    // Narrowed: axe on the chosen sections only (the chosen layers had
    // theirs, on the whole page, while open).
    if (!ONLY) await expectNoA11yViolations(page);
    else {
      const chosen = SECTIONS.filter(wanted);
      if (chosen.length > 0)
        await expectNoA11yViolations(
          page,
          [],
          chosen.map((name) => `[data-testid="gallery-${name}"]`),
        );
    }

    await page.setViewportSize({ width: 320, height: v.size.height });
    await expectNoHorizontalOverflow(page);
  });
}

/**
 * The page frame (/gallery/page-frame): the long demo page in the shell's
 * stand-in, at the top (breadcrumb, title, meta, actions or the phone's
 * overflow button, sections) and scrolled past the title (the pinned bar
 * with title and primary action over the list), each against its
 * baseline with axe. Its own test, so the wide gallery's axe runs stay as
 * they were. CSS and test-id locators only (Firefox, see above).
 */
function pageFrameTest(v: Variant): void {
  test(`page frame ${v.id}`, async ({ page }, testInfo) => {
    test.skip(!wanted("page-frame"), "not in NETRICS_VISUAL_SECTIONS");
    // Two whole-page axe runs on a long page: slow in WebKit on a busy
    // machine.
    test.slow(
      testInfo.project.name === "webkit",
      "WebKit's axe runs on the long page are slow",
    );
    await useSize(page, v);
    const response = await page.goto(
      `/gallery/page-frame?theme=${v.theme}&locale=${v.locale}`,
    );
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
    const container = page.getByTestId("page-frame-demo");
    await expect(container.locator("h1")).toHaveCount(1);
    const bar = page.getByTestId("page-bar");
    await expect(bar).not.toHaveAttribute("data-pinned");
    // The pointer on the strip at the top, off anything with a hover look.
    await page.mouse.move(2, 2);

    await snap(page, "page-frame-top", v);
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);

    // The same offset every run: the title is gone, the list under the bar.
    await container.evaluate((element) => element.scrollTo({ top: 640 }));
    await expect(bar).toHaveAttribute("data-pinned", "true");
    await expect
      .poll(() => bar.evaluate((element) => getComputedStyle(element).opacity))
      .toBe("1");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await snap(page, "page-frame-scrolled", v);
    await expectNoA11yViolations(page);
  });
}

/**
 * The Data editors' frame (/gallery/editor-frame): header, the edit pane
 * with a filter, a format and steps, the preview pane with a twelve-column
 * table, side by side or behind tabs. The reduced set of a rebuilt page:
 * every size and theme in English in Chromium, the phone in German, and
 * the laptop in WebKit and Firefox (11 images), each with axe.
 */
function editorFrameTest(v: Variant): void {
  test(`editor frame ${v.id}`, async ({ page }, testInfo) => {
    test.skip(!wanted("editor-frame"), "not in NETRICS_VISUAL_SECTIONS");
    const chromium = testInfo.project.name === "chromium";
    const taken =
      (chromium && v.locale === "en") ||
      (chromium && v.id === "phone-de-light") ||
      (!chromium && v.id === "laptop-en-light");
    test.skip(!taken, "not in the editor frame's reduced set");
    await useSize(page, v);
    const response = await page.goto(
      `/gallery/editor-frame?theme=${v.theme}&locale=${v.locale}`,
    );
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
    const container = page.getByTestId("editor-frame-demo");
    await expect(container.locator("h1")).toHaveCount(1);
    await expect(container.locator('[role="separator"]')).toHaveCount(1);
    // The pointer on the strip at the top, off anything with a hover look.
    await page.mouse.move(2, 2);
    await snap(page, "editor-frame", v);
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    // And at 320 px, the narrowest phone.
    await page.setViewportSize({ width: 320, height: v.size.height });
    await expectNoHorizontalOverflow(page);
  });
}

/**
 * The entry frame (/gallery/entry-frame): the app's EntryShell around
 * the short form (a sign-in) and the long German form (a Banner and two
 * field errors), filling the window. Its own reduced set, 12 images: in
 * Chromium every size and theme in English (the short form), and the
 * long form in German at laptop size in both themes; in WebKit and
 * Firefox the laptop, light, English. The brand pane's last tile flips
 * once on load: every animation has finished before the picture (and
 * snap() stops any that would not), so the picture is the flip's end
 * state. Each test runs axe and the 320 px check on its state, and the
 * Chromium tests at laptop and phone size on the other states too (the
 * finished state, and the other form), so every state is checked in
 * both languages.
 */
function entryFrameTest(v: Variant): void {
  test(`entry frame ${v.id}`, async ({ page }, testInfo) => {
    test.skip(!wanted("entry-frame"), "not in NETRICS_VISUAL_SECTIONS");
    const chromium = testInfo.project.name === "chromium";
    const long = chromium && v.size.name === "laptop" && v.locale === "de";
    const taken =
      (chromium && v.locale === "en") ||
      long ||
      (!chromium && v.id === "laptop-en-light");
    test.skip(!taken, "not in the entry frame's reduced set");
    const open = async (state: "short" | "long" | "done") => {
      await useSize(page, v);
      const response = await page.goto(
        `/gallery/entry-frame?theme=${v.theme}&locale=${v.locale}&state=${state}`,
      );
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
      await expect(page.locator("html")).toHaveAttribute("lang", v.locale);
      await expect(page.locator("main")).toHaveCount(1);
      await expect(page.locator("main h1")).toHaveCount(1);
      // The flip has ended (0.8 s, once): the picture is its end state.
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document
                .getAnimations()
                .filter((animation) => animation.playState === "running")
                .length,
          ),
        )
        .toBe(0);
    };
    const check = async () => {
      await expectNoA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await page.setViewportSize({ width: 320, height: v.size.height });
      await expectNoHorizontalOverflow(page);
    };

    const state = long ? "long" : "short";
    await open(state);
    // The brand pane from narrow up only (a style check, not a
    // visibility query: see the Firefox note above).
    expect(
      await page
        .locator('[data-slot="entry-frame-brand"]')
        .evaluate((pane) => getComputedStyle(pane).display),
    ).toBe(
      v.size.name === "phone" || v.size.name === "tablet" ? "none" : "flex",
    );
    // The pointer off anything with a hover look.
    await page.mouse.move(2, 2);
    await snap(page, long ? "entry-frame-long" : "entry-frame", v);
    await check();

    // The other states, checked only (no picture).
    if (chromium && (v.size.name === "laptop" || v.id === "phone-en-light"))
      for (const other of ["short", "long", "done"] as const) {
        if (other === state) continue;
        await open(other);
        await check();
      }
  });
}

/**
 * The stage frame (/gallery/stage-frame): StageFrame around a picture
 * editor's stand-in, the bar with long German labels, a banner, twelve
 * slides, a 16:9 box and a long inspector form with a pinned footer, in
 * the layout of each width (phone: one column; tablet: the compact rail
 * and the sheet at half; laptop: the compact rail and the 304 px
 * inspector; wide: the 208 px rail and the 352 px inspector). Ten
 * images, each with axe and the 320 px check: in Chromium every size and
 * theme in English but the dark phone (the one-column fallback the
 * Studio never shows; the light phone has its layout), and the laptop in
 * German, light (the long German labels in the bar, the rail and the
 * 304 px inspector); in WebKit and Firefox the laptop, light, English.
 * CSS and test-id locators only (Firefox, see above).
 */
const STAGE_FRAME_LAYOUTS = {
  phone: "stack",
  tablet: "sheet",
  laptop: "narrow",
  wide: "wide",
} as const;

function stageFrameTest(v: Variant): void {
  test(`stage frame ${v.id}`, async ({ page }, testInfo) => {
    test.skip(!wanted("stage-frame"), "not in NETRICS_VISUAL_SECTIONS");
    const chromium = testInfo.project.name === "chromium";
    const taken =
      (chromium && v.locale === "en" && v.id !== "phone-en-dark") ||
      (chromium && v.id === "laptop-de-light") ||
      (!chromium && v.id === PAGE_VARIANT_OTHER_ENGINES);
    test.skip(!taken, "not in the stage frame's reduced set");
    await useSize(page, v);
    const response = await page.goto(
      `/gallery/stage-frame?theme=${v.theme}&locale=${v.locale}`,
    );
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
    const frame = page.getByTestId("stage-frame");
    await expect(frame.locator("h1")).toHaveCount(1);
    await hydrated(frame.locator('[data-slot="stage-frame-handle"]'));
    // The layout of the window's width, after hydration.
    await expect(frame).toHaveAttribute(
      "data-layout",
      STAGE_FRAME_LAYOUTS[v.size.name],
    );
    // The pointer on the strip at the top, off anything with a hover look.
    await page.mouse.move(2, 2);
    await snap(page, "stage-frame", v);
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    // And at 320 px, the narrowest phone.
    await page.setViewportSize({ width: 320, height: v.size.height });
    await expectNoHorizontalOverflow(page);
  });
}

/**
 * One gallery, page frame and editor frame test per variant, registered in
 * this order: Playwright's `--shard` cuts the list of tests into
 * consecutive pieces of equal count, so the order decides what a shard
 * holds. The variants run size by size within a language and theme (phone
 * to wide), so every piece of 12 (a quarter) or 24 (a half) tests holds all
 * four sizes, the cheap ones and the whole-page ones alike, and the shards
 * of CI's gallery jobs take about the same time.
 */
for (const v of interleavedVariants()) {
  galleryTest(v);
  pageFrameTest(v);
  editorFrameTest(v);
  entryFrameTest(v);
  stageFrameTest(v);
}
