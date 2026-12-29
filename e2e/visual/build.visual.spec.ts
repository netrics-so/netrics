import {
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { test } from "./capture-resize.ts";

import { dashboardsEn } from "../../apps/web/src/messages/dashboards/en.ts";
import { screensEn } from "../../apps/web/src/messages/screens/en.ts";
import { settingsEn } from "../../apps/web/src/messages/settings/en.ts";
import { workspaceEn } from "../../apps/web/src/messages/workspace/en.ts";
import postgres from "postgres";

import { clientRendered } from "../support/client-rendered.ts";
import { hydrated } from "../support/hydrated.ts";
import { fill } from "../support/labels.ts";
import { ORIGIN } from "../support/origin.ts";
import { installedAppPortfolioHref } from "../../apps/web/src/lib/build-links.ts";
import { PRESS_SETTLE_MS } from "../../apps/web/src/lib/press-gate.ts";
import { seedFailingSource } from "../support/failing-source.ts";
import { ownerUrl } from "../support/owner-db.ts";
import { startWorkspace } from "../support/session.ts";
import { finishUpdate } from "../support/store-template.ts";
import { CONTENT, openAreaPage } from "./area-page.ts";
import {
  checkBuildPage,
  maskArchivedName,
  openBuildPage,
} from "./build-page.ts";
import {
  seedBuildWorkspace,
  type BuildSeedOptions,
  type BuildWorkspace,
} from "./build-seed.ts";
import { forEachPageVariant, pageVariants, type Variant } from "./variants.ts";

/**
 * The Build area's page states (spec "Testing", Visual): Overview,
 * Dashboards, a dashboard, Templates, Goals, Themes, Screens and
 * `/devices/approve`, each in the reduced set of variants, opened on the
 * seed of build-seed.ts through openBuildPage (build-page.ts). CI runs this
 * spec in its own suite (NETRICS_VISUAL_SUITE=build, e2e/visual/suite.ts).
 *
 * Each task of the stage adds its states as its own top-level
 * `test.describe` at the end of this file.
 */

const MINUTE = 60_000;

/** A JSON GET through the web app, answered 200. */
async function read<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get(path);
  expect(response.status(), `${path}: ${await response.text()}`).toBe(200);
  return (await response.json()) as T;
}

/** "Games (archived 2026-12-14)": the day of the swap is not the seed's. */
const undated = (name: string) =>
  name.replace(/\d{4}-\d{2}-\d{2}\)$/, "<date>)");

/**
 * What the pages of a seeded workspace show, read back through the API
 * the pages use, with ids replaced by names and times by minutes before
 * the seed's clock, so two seeds compare equal only when they wrote the
 * same things.
 */
async function readBack(page: Page, seed: BuildWorkspace) {
  const ws = `/v1/workspaces/${seed.workspaceId}`;
  const before = (at: string | null) =>
    at === null ? null : (seed.clock.getTime() - Date.parse(at)) / MINUTE;
  type Dashboard = {
    id: string;
    name: string;
    projectId: string | null;
    slideCount: number;
    widgetCount: number;
    screenCount: number;
    archivedAt: string | null;
    updatedAt: string;
    theme: { name: string };
    accent: string;
  };
  const { dashboards } = await read<{ dashboards: Dashboard[] }>(
    page,
    `${ws}/dashboards?archived=include`,
  );
  const dashboardName = new Map(dashboards.map((d) => [d.id, undated(d.name)]));
  type Device = {
    name: string;
    dashboardId: string | null;
    platform: string | null;
    scope: { values: unknown } | null;
    lastSeenAt: string | null;
    revokedAt: string | null;
  };
  const { devices } = await read<{ devices: Device[] }>(page, `${ws}/devices`);
  type Goal = {
    name: string;
    metricKey: string;
    target: number;
    current: { value: number | null; progress: number | null } | null;
  };
  const { goals } = await read<{ goals: Goal[] }>(page, `${ws}/goals`);
  const { themes } = await read<{ themes: { name: string }[] }>(
    page,
    `${ws}/themes`,
  );
  type Install = {
    name: string;
    updateAvailable: boolean;
    openUpdate: unknown;
    lastUpdate: { dashboards: { swappedAt: string | null }[] } | null;
    dashboardIds: string[];
  };
  const installs = async (template: "stores" | "developer") =>
    (
      await read<{ installs: Install[] }>(
        page,
        `${ws}/dashboard-templates/${template}/installs`,
      )
    ).installs.map((install) => ({
      template,
      name: install.name,
      updateAvailable: install.updateAvailable,
      open: install.openUpdate !== null,
      swapped:
        install.lastUpdate?.dashboards.some((d) => d.swappedAt !== null) ??
        false,
      dashboards: install.dashboardIds.map((id) => dashboardName.get(id)),
    }));
  const byName = <T extends { name: string }>(items: T[]) =>
    items.sort((a, b) => a.name.localeCompare(b.name));
  return {
    names: seed.names,
    dashboards: byName(
      dashboards.map((d) => ({
        name: undated(d.name),
        inProject: d.projectId === seed.projectId,
        slides: d.slideCount,
        widgets: d.widgetCount,
        screens: d.screenCount,
        archived: d.archivedAt !== null,
        changed: before(d.updatedAt),
        theme: d.theme.name,
        accent: d.accent,
      })),
    ),
    devices: byName(
      devices.map((d) => ({
        name: d.name,
        dashboard: d.dashboardId ? dashboardName.get(d.dashboardId) : null,
        platform: d.platform,
        scope: d.scope?.values ?? null,
        seen: before(d.lastSeenAt),
        revoked: d.revokedAt !== null,
      })),
    ),
    goals: byName(
      goals.map((g) => ({
        name: g.name,
        metric: g.metricKey,
        target: g.target,
        value: g.current?.value ?? null,
        progress: g.current?.progress ?? null,
      })),
    ),
    themes: themes.map((t) => t.name).sort(),
    installs: byName([
      ...(await installs("stores")),
      ...(await installs("developer")),
    ]),
  };
}

test("the build seed is the same twice", async ({ page }) => {
  test.setTimeout(240_000);
  const options: BuildSeedOptions = {
    screens: true,
    goals: true,
    theme: true,
    installs: ["stores", "developer", "update", "updated"],
  };
  // Each read straight after its seed: the second seed signs another
  // account in on the page.
  const first = await seedBuildWorkspace(page, options);
  const firstRead = await readBack(page, first);
  const second = await seedBuildWorkspace(page, options);
  const secondRead = await readBack(page, second);

  expect(second.workspaceId).not.toBe(first.workspaceId);
  expect(secondRead).toEqual(firstRead);
  // What the states count on, read back, not taken from the seed's ids.
  expect(firstRead.dashboards.filter((d) => d.archived)).toHaveLength(1);
  // Lobby, Sales, Brand, the iPad's long-named one, and one per install
  // (the updated one twice: its copy and the archived original).
  expect(firstRead.dashboards).toHaveLength(4 + 5);
  expect(firstRead.devices).toHaveLength(5);
  expect(firstRead.devices.filter((d) => d.revoked)).toHaveLength(1);
  expect(
    firstRead.devices.filter((d) => d.dashboard === first.names.lobby),
  ).toHaveLength(2);
  expect(firstRead.goals.map((g) => g.progress)).toEqual(
    expect.arrayContaining([null, 1.2, 0.4]),
  );
  expect(firstRead.themes).toEqual([first.names.theme]);
  expect(
    firstRead.installs.map((i) => [i.name, i.updateAvailable, i.swapped]),
  ).toEqual(
    expect.arrayContaining([
      [first.names.installUpdate, true, false],
      [first.names.installUpdated, false, true],
    ]),
  );
  expect(first.installs.update).not.toBeNull();
  expect(first.installs.updated).not.toBeNull();
  expect(first.dashboards.archived).not.toBeNull();
});

// Themes: the seeded custom theme "Signal" (from netrics Dark,
// shown by Brand) above the five built-ins, each card's picture the
// theme's sample slide (ThemePreview, as it is).
test.describe("themes", () => {
  forEachPageVariant((v) => {
    test(`themes ${v.id}`, async ({ page, context }) => {
      await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/settings/themes`,
        { theme: true },
      );
      const cards = page.locator(`${CONTENT} [data-testid="theme-card"]`);
      await expect(cards).toHaveCount(1 + 5);
      // Hydrated: the menu and Customize answer, the previews are final.
      await hydrated(cards.first());
      await checkBuildPage(page, "themes", v);
    });
  });
});

// Screens: the seed's five screens, the revoked one only under
// its tile, so four rows under All: two TVs on Lobby (one online, one
// offline for three days), the iPad last opened an hour ago on a
// dashboard with a long name, and the wall screen with a long name fixed
// to a country, each with its status, dashboard, last seen, app and
// display. The long names are cut with their title on wide rows and wrap
// in stacked ones.
test.describe("screens", () => {
  forEachPageVariant((v) => {
    test(`screens ${v.id}`, async ({ page, context }) => {
      const seed = await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/screens`,
        { screens: true },
      );
      const table = page.locator(`${CONTENT} table`);
      await expect(
        table.getByRole("link", {
          name: new RegExp(`^${seed.names.screenOnline}`),
        }),
      ).toBeVisible();
      await expect(
        table.getByRole("row").filter({ has: page.getByRole("link") }),
      ).toHaveCount(4);
      // Hydrated: the tiles and menus answer, the times are the browser's.
      await hydrated(table.getByRole("link").first());
      await checkBuildPage(page, "screens", v);
    });
  });
});

// Goals: the seeded goals (reached, in progress, no data, and an
// amount goal in EUR with a country filter) as a table with progress bars;
// and that amount goal's flyout, open (`layer`), its currency and filter
// value read from the metric routes.
test.describe("goals", () => {
  forEachPageVariant((v) => {
    test(`goals ${v.id}`, async ({ page, context }) => {
      await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/goals`,
        { goals: true },
      );
      const table = page.locator(`${CONTENT} table`);
      await expect(table.locator("tbody tr")).toHaveCount(4);
      // Hydrated: the tiles and the row menus answer.
      await hydrated(table);
      await checkBuildPage(page, "goals", v);
    });

    test(`goal-flyout ${v.id}`, async ({ page, context }) => {
      await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/goals?goal=${s.goals!.amount}`,
        { goals: true },
      );
      const layer = page.locator('[data-slot="flyout"]');
      await expect(layer).toBeVisible();
      await expect(layer).not.toHaveAttribute("data-starting-style");
      await hydrated(layer);
      // The currency's total this period and the filter's value, loaded.
      await expect(layer).toContainText("620");
      await expect(
        layer.locator('[data-slot="combobox-trigger"]').last(),
      ).not.toHaveText("");
      await checkBuildPage(page, "goal-flyout", v, { layer });
    });
  });
});

// Screen flyout. Opened as the page opens it, unscrolled (it
// starts on itself, not in a field), the day each screen was paired
// masked (the seed's own day):
// - "screen-flyout", at phone and laptop: the flyout's main case, the
//   offline TV "Lobby entrance": "Offline · Apple TV" under its name, the
//   red notice with when it was last seen and what to check, then Health
//   and the start of the settings, Revoke screen, Cancel and Save below.
// - "screen-flyout-scoped", at tablet and wide: the online wall screen
//   with the long name on Sales, fixed to the country DE: the title
//   wrapped, Health, the settings (Mode a fixed Screen view on an Apple
//   TV, with the reason) and, as far as the window shows,
//   "Limit what this screen shows" with Country ticked and DE chosen.
async function screenFlyoutState(
  page: Page,
  v: Variant,
  name: string,
  seed: BuildWorkspace,
): Promise<void> {
  const flyout = page.getByRole("dialog", { name });
  await expect(flyout).toBeVisible();
  await expect(flyout).toBeFocused();
  await hydrated(flyout);
  const filter = seed.names.filter!;
  if (name === seed.names.screenScoped)
    await expect(
      flyout.getByRole("combobox", {
        name: fill(screensEn.screens.flyout.scopeValues, { name: filter }),
      }),
    ).toHaveText("DE");
  await checkBuildPage(page, state(name, seed), v, {
    layer: flyout,
    mask: [
      flyout
        .locator("dl > div")
        .filter({
          has: page.getByText(screensEn.screens.flyout.paired, {
            exact: true,
          }),
        })
        .locator("dd"),
    ],
  });
}
const state = (name: string, seed: BuildWorkspace) =>
  name === seed.names.screenScoped ? "screen-flyout-scoped" : "screen-flyout";

test.describe("screen-flyout", () => {
  pageVariants(
    ["phone-en-light", "phone-en-dark", "laptop-en-light", "laptop-en-dark"],
    (v) => {
      test(`screen-flyout ${v.id}`, async ({ page, context }) => {
        const seed = await openBuildPage(
          page,
          context,
          v,
          (s) =>
            `/workspaces/${s.workspaceId}/screens?screen=${s.screens!.offline}`,
          { screens: true },
        );
        await screenFlyoutState(page, v, seed.names.screenOffline!, seed);
      });
    },
  );
});

test.describe("screen-flyout-scoped", () => {
  pageVariants(
    ["tablet-en-light", "tablet-en-dark", "wide-en-light", "wide-en-dark"],
    (v) => {
      test(`screen-flyout-scoped ${v.id}`, async ({ page, context }) => {
        const seed = await openBuildPage(
          page,
          context,
          v,
          (s) =>
            `/workspaces/${s.workspaceId}/screens?screen=${s.screens!.scoped}`,
          { screens: true },
        );
        await screenFlyoutState(page, v, seed.names.screenScoped!, seed);
      });
    },
  );
});

// Dashboards: the project's dashboards as cards, last changed
// first: Lobby on two screens, Sales on one (fixed to a country), Brand on
// none since its screen was revoked, the swapped copy of the updated
// install, the iPad's long-named one, the template install with an update
// ("Update available"); the tiles with Update available and Archived.
// The full reduced set of variants.
//
// Three more states in a few variants each (the task's 20 baselines): a
// card's menu open (the layer: Open in Studio, Show on screens, TV mode,
// Duplicate, Delete; laptop in all three engines, and a phone); the Archived tile
// pressed with the archived original muted,
// its reason inside, its dated name masked; and an active project
// without dashboards (the empty state, New dashboard twice).
test.describe("dashboards", () => {
  forEachPageVariant((v) => {
    test(`dashboards ${v.id}`, async ({ page, context }) => {
      await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/dashboards`,
        { screens: true, installs: ["update", "updated"] },
      );
      const cards = page.locator(`${CONTENT} [data-testid="dashboard-card"]`);
      await expect(cards).toHaveCount(6);
      // Hydrated: the tiles and menus answer, the times are the browser's.
      await hydrated(cards.first().getByRole("link"));
      // Taller than the window: Firefox may pin the header's bar while
      // the shot is taken (area-page.ts, UNPINNED).
      await checkBuildPage(page, "dashboards", v, { unpinned: true });
    });
  });

  pageVariants(["laptop-en-light", "phone-en-dark"], (v) => {
    test(`dashboards-menu ${v.id}`, async ({ page, context }) => {
      const seed = await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/dashboards`,
        { screens: true },
      );
      const name = seed.names.lobby!;
      const lobby = page
        .locator(`${CONTENT} [data-testid="dashboard-card"]`)
        .filter({ hasText: name })
        .first();
      const trigger = lobby.getByRole("button", { name: new RegExp(name) });
      await hydrated(lobby.getByRole("link"));
      await lobby.hover();
      await trigger.click();
      const layer = page.getByRole("menu");
      await expect(layer).toBeVisible();
      await expect(layer.getByRole("menuitem")).toHaveCount(5);
      // A layer is snapped as the window shows it, so the content's scroll
      // position is in the picture. Playwright scrolls its target into
      // view for hover and click, by however much it lies outside the
      // content at that moment (and with other alignments on a retry): on
      // the phone the content was sometimes left scrolled down to the
      // pinned bar (#1283). So the position is set here, from the top: the
      // card just wholly in view (`block: "nearest"`), as the baseline
      // shows it. The menu follows its trigger there before the shot.
      const content = page.locator(CONTENT);
      await content.evaluate((element) =>
        element.scrollTo({ top: 0, behavior: "instant" }),
      );
      await lobby.evaluate((card) =>
        card.scrollIntoView({ block: "nearest", behavior: "instant" }),
      );
      await expect
        .poll(async () => {
          const [menu, button] = await Promise.all([
            layer.boundingBox(),
            trigger.boundingBox(),
          ]);
          if (!menu || !button) return false;
          // Next to its trigger, above or below it (sideOffset 6).
          return (
            Math.abs(menu.y + menu.height + 6 - button.y) <= 1 ||
            Math.abs(button.y + button.height + 6 - menu.y) <= 1
          );
        })
        .toBe(true);
      // The pointer on the trigger, as the baseline shows it. The click
      // leaves it where the trigger was then, which on the phone is not
      // where the scroll above puts it when Playwright scrolled another
      // way first (a retried click); the browser then moves the hover
      // off the trigger with a mouse move of its own a moment after the
      // scroll, and the trigger was drawn at rest (11 pixels, its circle).
      const box = (await trigger.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect
        .poll(() => trigger.evaluate((button) => button.matches(":hover")))
        .toBe(true);
      await checkBuildPage(page, "dashboards-menu", v, { layer });
    });
  });

  pageVariants(["laptop-en-dark", "tablet-en-light", "phone-en-light"], (v) => {
    test(`dashboards-archived ${v.id}`, async ({ page, context }) => {
      await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/dashboards?show=archived`,
        { installs: ["updated"] },
      );
      const cards = page.locator(`${CONTENT} [data-testid="dashboard-card"]`);
      await expect(cards).toHaveCount(1);
      await hydrated(cards.first().getByRole("button"));
      await checkBuildPage(page, "dashboards-archived", v, {
        mask: maskArchivedName(page),
      });
    });
  });

  pageVariants(["laptop-en-dark", "tablet-en-light", "phone-en-light"], (v) => {
    test(`dashboards-empty ${v.id}`, async ({ page, context }) => {
      await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/dashboards`,
        { project: "empty" },
      );
      const content = page.locator(CONTENT);
      // The header's New dashboard and the empty state's.
      const creates = content.getByRole("link", {
        name: dashboardsEn.dashboardsPage.newDashboard,
      });
      await expect(creates).toHaveCount(2);
      await hydrated(creates.last());
      await checkBuildPage(page, "dashboards-empty", v);
    });
  });
});

// The template update's Review step: the App portfolio with an
// update (seed `installs: ["update"]`) at its update page, nothing decided
// yet: the frame with its Stepper on Review, the summary line, "Remove all
// suggested" and "Keep all", one Card per record (the dashboard's conflict
// as a radio group with both versions labelled, the measures' two proposed
// removals, the other changes behind their disclosures), "Before you
// continue" linking the three open decisions, and the footer with "Apply
// as drafts" disabled. The full reduced set of variants (10 baselines).
test.describe("update-review", () => {
  forEachPageVariant((v) => {
    test(`update-review ${v.id}`, async ({ page, context }) => {
      await openBuildPage(
        page,
        context,
        v,
        (s) =>
          `/workspaces/${s.workspaceId}/dashboards/stores/updates/${s.installs.update!.requestId}`,
        { installs: ["update"] },
      );
      const u = dashboardsEn.storeUpdate;
      // The plan is read on the client: its decisions are in.
      await expect(
        page.getByRole("group", { name: u.issues.title }),
      ).toBeVisible();
      await expect(page.getByRole("radiogroup")).toHaveCount(3);
      await expect(
        page.getByRole("button", { name: u.bulk.keepAll }),
      ).toBeVisible();
      await hydrated(page.getByRole("button", { name: u.apply }));
      await checkBuildPage(page, "update-review", v, { wizard: true });
    });
  });
});

// Pairing a screen. The code in each is the tests' obviously
// fake fixture code, and the API's pairing answers are stood in for
// (fakePairing), so no state pairs a real screen or meets the pairing
// rate limit:
// - "pair-flyout": Screens with the pairing flyout open as a link opens
//   it (`?pair=1&dashboard=<Lobby>&code=`): the code grouped as the TV
//   shows it and "No code yet?" closed under it, Show on Lobby, the Name
//   suggested by the code's platform
//   ("Browser"), the workspace that gets the screen and the caution to
//   pair only a screen in sight, Cancel and Pair screen.
// - "approve": /devices/approve?code= (a TV's QR code) in the site
//   frame (its content container is snapped, as a shell page's is; the
//   frame's bar is the shell's): the header, the same form (with "No
//   code yet?" closed) in a Card in a 720 px column, with the workspace and
//   the caution above Pair screen in its footer; one workspace, so no
//   Workspace select.
// - "approve-done": that page after Pair screen: the success page state
//   in place of header and form ("Lobby left is paired", where it went,
//   what the TV does next), Open Screens (focused) and Pair another.
const FAKE_CODE = "ACDE-FGHJ";

/** The pairing API's answers for FAKE_CODE: a browser screen. */
async function fakePairing(page: Page): Promise<void> {
  await page.route("**/v1/device-pairings/lookup", (route) =>
    route.fulfill({ json: { pairing: { platform: "web" } } }),
  );
  await page.route("**/v1/workspaces/*/devices/approve", (route) => {
    const body = route.request().postDataJSON() as {
      name: string;
      dashboardId: string | null;
    };
    return route.fulfill({
      json: {
        device: {
          id: "00000000-0000-4000-8000-0000000000a1",
          name: body.name,
          dashboardId: body.dashboardId,
          rotation: 0,
          displayMode: "scroll",
          screen: null,
          platform: "web",
          scope: null,
          createdAt: "2026-12-14T09:00:00.000Z",
          lastSeenAt: null,
          revokedAt: null,
          heartbeat: null,
        },
      },
    });
  });
}

test.describe("pair-flyout", () => {
  forEachPageVariant((v) => {
    test(`pair-flyout ${v.id}`, async ({ page, context }) => {
      await fakePairing(page);
      await openBuildPage(
        page,
        context,
        v,
        (s) =>
          `/workspaces/${s.workspaceId}/screens?pair=1&dashboard=${s.dashboards.lobby}&code=${FAKE_CODE}`,
      );
      const pairing = workspaceEn.devices.pairing;
      const flyout = page.getByRole("dialog", { name: pairing.flyoutTitle });
      await expect(flyout).toBeVisible();
      await expect(flyout).not.toHaveAttribute("data-starting-style");
      await hydrated(flyout);
      await expect(flyout.getByLabel(pairing.code)).toBeFocused();
      await expect(flyout.getByLabel(pairing.name)).toHaveValue("Browser");
      await checkBuildPage(page, "pair-flyout", v, { layer: flyout });
    });
  });
});

/** /devices/approve?code=, filled in and hydrated. */
async function openApprove(
  page: Page,
  context: BrowserContext,
  v: Variant,
): Promise<void> {
  await fakePairing(page);
  await openBuildPage(
    page,
    context,
    v,
    () => `/devices/approve?code=${FAKE_CODE}`,
  );
  const pairing = workspaceEn.devices.pairing;
  await hydrated(page.getByRole("button", { name: pairing.pair }));
  await expect(page.getByLabel(pairing.name)).toHaveValue("Browser");
}

// Phone and laptop only: the page is a 720 px column, so tablet and wide
// draw the same picture as laptop (byte-identical for approve-done).
test.describe("approve", () => {
  pageVariants(
    ["phone-en-light", "phone-en-dark", "laptop-en-light", "laptop-en-dark"],
    (v) => {
      test(`approve ${v.id}`, async ({ page, context }) => {
        await openApprove(page, context, v);
        await checkBuildPage(page, "approve", v);
      });

      test(`approve-done ${v.id}`, async ({ page, context }) => {
        await openApprove(page, context, v);
        const pairing = workspaceEn.devices.pairing;
        await page.getByLabel(pairing.name).fill("Lobby left");
        await page.getByRole("button", { name: pairing.pair }).click();
        const open = page.getByRole("link", {
          name: pairing.approve.openScreens,
        });
        await expect(open).toBeFocused();
        await expect(page).not.toHaveURL(/code=/);
        await checkBuildPage(page, "approve-done", v);
      });
    },
  );
});

// The template update's Publish and Switch screens steps, from
// the same install (seed `installs: ["update"]`) carried through the API
// to the step shown (finishUpdate, stopped before it).
const updatePath = (s: BuildWorkspace) =>
  `/workspaces/${s.workspaceId}/dashboards/stores/updates/${s.installs.update!.requestId}`;

// Publish, stopped at a draft: "Publish all in order" confirmed, and the
// last draft in publishing order found edited since its impact was read
// (its confirmed version is not the one in data settings), so the run
// publishes the drafts before it and stops there: the error Banner with
// what is and is not published and the way to the draft, the drafts
// table with its states and the stopped draft's error as its row's
// detail, the dashboard's Card waiting for the drafts. The Stepper on
// Publish.
test.describe("update-publish", () => {
  forEachPageVariant((v) => {
    test(`update-publish ${v.id}`, async ({ page, context }) => {
      const s = await openBuildPage(page, context, v, updatePath, {
        installs: ["update"],
      });
      const { requestId } = s.installs.update!;
      await finishUpdate(page, s.workspaceId, requestId, {
        stopBefore: "publish",
      });
      const { installs } = await read<{
        installs: {
          requestId: string;
          openUpdate: { drafts: { recordId: string }[] } | null;
        }[];
      }>(
        page,
        `/v1/workspaces/${s.workspaceId}/dashboard-templates/stores/installs`,
      );
      const drafts = installs.find((i) => i.requestId === requestId)!
        .openUpdate!.drafts;
      const stopAt = drafts.at(-1)!.recordId;
      await page.route("**/updates/*/publish", async (route) => {
        const body = route.request().postDataJSON() as {
          versions: { recordId: string; version: number }[];
        };
        await route.continue({
          postData: JSON.stringify({
            versions: body.versions.map((entry) =>
              entry.recordId === stopAt
                ? { ...entry, version: entry.version + 1 }
                : entry,
            ),
          }),
        });
      });
      await page.reload();
      const u = dashboardsEn.storeUpdate;
      const publishAll = page.getByRole("button", {
        name: u.progress.publishAll,
      });
      await hydrated(publishAll);
      await publishAll.click();
      const confirm = page
        .getByRole("dialog")
        .getByRole("button", { name: "Publish", exact: true });
      await expect(confirm).toBeEnabled();
      await confirm.click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const banner = page.getByRole("alert").filter({
        hasText: "Publishing stopped at",
      });
      await expect(banner).toBeVisible();
      await expect(
        page
          .getByRole("navigation", { name: u.stepper.label })
          .locator('[aria-current="step"]'),
      ).toContainText(u.stepper.publish);
      await page.unroute("**/updates/*/publish");
      await checkBuildPage(page, "update-publish", v, { wizard: true });
    });
  });
});

// Switch screens: the drafts published and the updated copy made, a
// screen on the original: the dashboard's Card says the screens show
// the original, Copy done, Compare's two links, "Moves 1 screen: Lobby
// TV" and "Switch 1 screen"; the Stepper on Switch screens. One screen:
// the API lists screens of the same age in no fixed order, so two would
// be named in either order.
test.describe("update-switch", () => {
  forEachPageVariant((v) => {
    test(`update-switch ${v.id}`, async ({ page, context }) => {
      const s = await openBuildPage(page, context, v, updatePath, {
        installs: ["update"],
        screens: true,
      });
      const { originalId } = await finishUpdate(
        page,
        s.workspaceId,
        s.installs.update!.requestId,
        { stopBefore: "swap" },
      );
      const moved = await page.request.patch(
        `/v1/workspaces/${s.workspaceId}/devices/${s.screens!.online}`,
        { headers: { origin: ORIGIN }, data: { dashboardId: originalId } },
      );
      expect(moved.status(), await moved.text()).toBe(200);
      await page.reload();
      const u = dashboardsEn.storeUpdate;
      const switchScreens = page.getByRole("button", {
        name: "Switch 1 screen",
      });
      await hydrated(switchScreens);
      await expect(
        page
          .getByRole("navigation", { name: u.stepper.label })
          .locator('[aria-current="step"]'),
      ).toContainText(u.stepper.switch);
      await checkBuildPage(page, "update-switch", v, { wizard: true });
    });
  });
});

// Theme editor: the seeded theme "Signal" (from netrics Dark)
// in the editor frame, as the window shows it (the panes scroll on their
// own).
// - "theme-editor": clean, all pairs AA: the form (Name and Text size,
//   then the colour groups two fields a row) beside the sample slide and
//   the contrast table at laptop and wide; the form behind the Edit tab
//   on tablets and phones. Not at wide-en-light and tablet-en-dark (their
//   other theme shows the same layout), which the two states below use.
// - "theme-editor-warn" (laptop, dark): Muted darkened to 4.02:1 on the
//   surface: "1 pair below AA" in the chip, the line beside Save, the
//   warning at Muted's field, "Below AA" in the table; Save enabled.
// - "theme-editor-blocked" (wide, light): Text the colour of the canvas
//   (too low on both its pairs) and an unfinished Border "#2a": the chip
//   "2 pairs too low", the errors at the fields, "Too low" in the table,
//   Save disabled.
async function openThemeEditor(
  page: Page,
  context: BrowserContext,
  v: Variant,
) {
  const seed = await openBuildPage(
    page,
    context,
    v,
    (s) => `/workspaces/${s.workspaceId}/settings/themes/${s.themeId}`,
    { theme: true },
  );
  const content = page.locator(CONTENT);
  const name = content.getByRole("textbox").first();
  await expect(name).toHaveValue(seed.names.theme!);
  // Hydrated: the fields answer, the preview is final.
  await hydrated(name);
  const t = settingsEn.themes;
  return (token: keyof typeof t.tokens) =>
    content.getByRole("textbox", { name: t.tokens[token].label, exact: true });
}

test.describe("theme-editor", () => {
  pageVariants(
    [
      "laptop-en-light",
      "laptop-en-dark",
      "wide-en-dark",
      "tablet-en-light",
      "phone-en-light",
      "phone-en-dark",
    ],
    (v) => {
      test(`theme-editor ${v.id}`, async ({ page, context }) => {
        await openThemeEditor(page, context, v);
        await checkBuildPage(page, "theme-editor", v, { window: true });
      });
    },
  );

  pageVariants(["laptop-en-dark"], (v) => {
    test(`theme-editor-warn ${v.id}`, async ({ page, context }) => {
      const colour = await openThemeEditor(page, context, v);
      await colour("muted").fill("#6b7280");
      await colour("muted").press("Tab");
      // The line beside Save ("1 pair is below AA: …").
      await expect(
        page
          .getByText("1 pair is below AA", { exact: false })
          // Save says it too, in its hidden description.
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
      // The sample slide shows Muted below AA on purpose: its text is
      // the state, not the page's; axe checks the rest.
      await checkBuildPage(page, "theme-editor-warn", v, {
        window: true,
        axeExclude: ['[data-testid="theme-preview"]'],
      });
    });
  });

  pageVariants(["wide-en-light"], (v) => {
    test(`theme-editor-blocked ${v.id}`, async ({ page, context }) => {
      const colour = await openThemeEditor(page, context, v);
      await colour("text").fill("#11141a");
      await colour("text").press("Tab");
      await colour("border").fill("#2a");
      await colour("border").press("Tab");
      await expect(colour("border")).toHaveAttribute("aria-invalid", "true");
      // The sample slide shows the chosen text below AA on purpose (as in
      // theme-editor-warn): its colours are the state; axe checks the rest.
      await checkBuildPage(page, "theme-editor-blocked", v, {
        window: true,
        axeExclude: ['[data-testid="theme-preview"]'],
      });
    });
  });
});

// Show on screens, three states in ten baselines:
// - "show-on-screens": Lobby's flyout opened from the list
//   (`?onscreens=<id>`), its screens read: "Lobby entrance" (offline) and
//   "Lobby TV" ticked, "Sales iPad" showing the long-named dashboard, and
//   the wall screen with the long name on Sales, fixed to DE, ticked here:
//   its row says it shows Sales now and that its limit to DE is removed;
//   Save names the count ("Show on 3 screens"); the revoked screen is
//   absent. Phone, tablet, laptop (three engines) and wide (6).
// - "show-on-screens-partial": the iPad and the wall ticked, the wall's
//   request answered 500: the Banner "1 of 2 screens changed", the reason
//   and what the wall still waits for; the screens read again. Phone and
//   laptop (2).
// - "show-on-screens-empty": a workspace without screens: the empty
//   state with "Pair a screen". Phone and laptop (2).
async function openShowOnScreens(
  page: Page,
  context: BrowserContext,
  v: Variant,
  screens: boolean,
) {
  const seed = await openBuildPage(
    page,
    context,
    v,
    (s) =>
      `/workspaces/${s.workspaceId}/dashboards?onscreens=${s.dashboards.lobby}`,
    { screens },
  );
  const flyout = page.getByRole("dialog", {
    name: dashboardsEn.showOnScreens.title,
  });
  await expect(flyout).toBeVisible();
  await expect(flyout).not.toHaveAttribute("data-starting-style");
  return { seed, flyout };
}

/** A screen's row in the flyout, by its name. */
const screenBox = (flyout: Locator, name: string) =>
  flyout.locator("label").filter({ hasText: name }).getByRole("checkbox");

test.describe("show-on-screens", () => {
  pageVariants(
    ["phone-en-light", "tablet-en-light", "laptop-en-light", "wide-en-dark"],
    (v) => {
      test(`show-on-screens ${v.id}`, async ({ page, context }) => {
        const { seed, flyout } = await openShowOnScreens(
          page,
          context,
          v,
          true,
        );
        const scoped = screenBox(flyout, seed.names.screenScoped!);
        await hydrated(scoped);
        await expect(flyout.getByRole("checkbox")).toHaveCount(4);
        await scoped.click();
        await expect(scoped).toBeChecked();
        await expect(flyout.getByTestId("show-on-screens-save")).toBeEnabled();
        // The click's focus off the row: the state, not a focus ring.
        await flyout.focus();
        await checkBuildPage(page, "show-on-screens", v, { layer: flyout });
      });
    },
  );

  pageVariants(["phone-en-dark", "laptop-en-dark"], (v) => {
    test(`show-on-screens-partial ${v.id}`, async ({ page, context }) => {
      let calls = 0;
      await page.route(/\/v1\/workspaces\/[^/]+\/devices\/[^/]+$/, (route) => {
        if (route.request().method() !== "PATCH") return route.fallback();
        calls += 1;
        return calls === 2
          ? route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ error: "internal_error" }),
            })
          : route.fallback();
      });
      const { seed, flyout } = await openShowOnScreens(page, context, v, true);
      const handheld = screenBox(flyout, seed.names.screenHandheld!);
      await hydrated(handheld);
      await handheld.click();
      await screenBox(flyout, seed.names.screenScoped!).click();
      await flyout.getByTestId("show-on-screens-save").click();
      const failure = flyout.getByTestId("show-on-screens-failure");
      await expect(failure).toBeVisible();
      await expect(handheld).toBeEnabled();
      expect(calls).toBe(2);
      await flyout.focus();
      await checkBuildPage(page, "show-on-screens-partial", v, {
        layer: flyout,
      });
    });
  });

  pageVariants(["phone-en-dark", "laptop-en-dark"], (v) => {
    test(`show-on-screens-empty ${v.id}`, async ({ page, context }) => {
      const { flyout } = await openShowOnScreens(page, context, v, false);
      const pair = flyout.getByRole("link", {
        name: dashboardsEn.showOnScreens.empty.pair,
      });
      await hydrated(pair);
      await checkBuildPage(page, "show-on-screens-empty", v, {
        layer: flyout,
      });
    });
  });
});

// Create dashboard: the "New dashboard" flyout open over the
// Dashboards list (the layer), unscrolled, Name first with the focus, in
// three states and the task's 10 baselines:
// - "dashboards-create-brand", at laptop in all three engines: Brand
//   chosen with the seeded app "Sky Garden" (its stored icon, no
//   network), the accent read from the icon (teal, "From the icon,
//   …:1 on the theme"), the app's name as the name, Create free.
// - "dashboards-create-blank", at phone (both themes) and tablet light:
//   Blank with the screen formats, TV (16:9) chosen.
// - "dashboards-create-error", at tablet dark and wide: Create pressed
//   without a name: the error at Name, which has the focus.
const createDashboard = dashboardsEn.createDashboard;

async function openCreate(
  page: Page,
  context: BrowserContext,
  v: Variant,
  choice: "blank" | "brand",
): Promise<{ flyout: Locator; seed: BuildWorkspace }> {
  const seed = await openBuildPage(
    page,
    context,
    v,
    (s) => `/workspaces/${s.workspaceId}/dashboards?new=${choice}`,
    { brandApp: choice === "brand" },
  );
  const flyout = page.getByRole("dialog", {
    name: dashboardsEn.dashboardsPage.newDashboard,
  });
  await expect(flyout).toBeVisible();
  await expect(flyout).not.toHaveAttribute("data-starting-style");
  await hydrated(flyout);
  return { flyout, seed };
}

test.describe("dashboards-create-brand", () => {
  pageVariants(["laptop-en-light", "laptop-en-dark"], (v) => {
    test(`dashboards-create-brand ${v.id}`, async ({ page, context }) => {
      const { flyout, seed } = await openCreate(page, context, v, "brand");
      const app = flyout.getByRole("combobox", {
        name: createDashboard.appOrSite,
      });
      await hydrated(app);
      await app.click();
      await page.getByRole("option", { name: seed.names.brandApp }).click();
      await expect(
        flyout.getByRole("textbox", {
          name: createDashboard.accent,
          exact: true,
        }),
      ).toHaveAccessibleDescription(/From the icon/);
      // The icon decoded (not only its box): its natural width.
      await expect
        .poll(() =>
          flyout
            .locator("img")
            .evaluate((img) => (img as HTMLImageElement).naturalWidth),
        )
        .toBeGreaterThan(0);
      await expect(
        flyout.getByRole("textbox", { name: createDashboard.name }),
      ).toHaveValue(seed.names.brandApp!);
      await checkBuildPage(page, "dashboards-create-brand", v, {
        layer: flyout,
      });
    });
  });
});

test.describe("dashboards-create-blank", () => {
  pageVariants(["phone-en-light", "phone-en-dark", "tablet-en-light"], (v) => {
    test(`dashboards-create-blank ${v.id}`, async ({ page, context }) => {
      const { flyout } = await openCreate(page, context, v, "blank");
      await expect(
        flyout.getByRole("radio", { name: "TV, 16:9", exact: true }),
      ).toBeChecked();
      await checkBuildPage(page, "dashboards-create-blank", v, {
        layer: flyout,
      });
    });
  });
});

test.describe("dashboards-create-error", () => {
  pageVariants(["tablet-en-dark", "wide-en-light", "wide-en-dark"], (v) => {
    test(`dashboards-create-error ${v.id}`, async ({ page, context }) => {
      const { flyout } = await openCreate(page, context, v, "blank");
      await flyout
        .page()
        .getByRole("button", { name: createDashboard.create })
        .click();
      const name = flyout.getByRole("textbox", { name: createDashboard.name });
      await expect(name).toHaveAccessibleDescription(
        createDashboard.nameRequired,
      );
      await expect(name).toBeFocused();
      await checkBuildPage(page, "dashboards-create-error", v, {
        layer: flyout,
      });
    });
  });
});

// The dashboard page: its chrome around the surface, which is
// masked (its look is tv-safety's job) and left out of axe (tv.css draws
// it in the dashboard's theme, not the admin tokens). Three states over
// the task's 10 baselines:
// - "dashboard-page": Sales, live with data, on one screen ("On 1
//   screen"), "1 slide · Changed 2 hours ago", Open in Studio with Show on
//   screens and TV mode beside it, the More menu; the view switch row on
//   Screen view (the visual's browsers have a fine pointer, so the phone
//   starts in screen view too), the shared Country filter and the surface.
//   On the phone the other actions fold into the overflow menu.
//   laptop-en-light in all three engines, phone-en-light, tablet-en-dark,
//   wide-en-dark.
// - "dashboard-archived": the updated install's archived original,
//   read-only: the Archived chip, Open in Studio and Show on screens
//   disabled with the reason, the info Banner with "Open the update";
//   its dated name masked (the heading only). laptop-en-dark,
//   phone-en-dark.
// - "dashboard-viewer": Sales for a viewer: no screen chip (no
//   devices:view), Open in Studio and Show on screens disabled with their
//   reasons, no Delete. tablet-en-light, phone-en-dark.
async function openDashboardPage(
  page: Page,
  context: BrowserContext,
  v: Variant,
  pick: (seed: BuildWorkspace) => string,
  options: Omit<BuildSeedOptions, "locale">,
) {
  const seed = await openBuildPage(
    page,
    context,
    v,
    (s) => `/workspaces/${s.workspaceId}/dashboards/${pick(s)}`,
    options,
  );
  const header = page.locator(`${CONTENT} header`).first();
  // Hydrated (the breadcrumb is there at every size), and the header's
  // "Changed …" in the browser's words.
  await hydrated(header.getByRole("navigation").getByRole("link"));
  await clientRendered(header);
  const surface = page.getByTestId("dashboard-surface");
  await expect(surface).toBeVisible();
  // Every seeded dashboard here has shared filters: their bar draws once
  // its client part runs, above the surface (one button on a phone).
  await expect(
    page.getByTestId("dashboard-filters").getByRole("button").first(),
  ).toBeVisible();
  // Every widget's reading answered (the page refreshes once a minute):
  // the masked surface has its final height.
  await page.waitForLoadState("networkidle");
  return { seed, surface };
}

/**
 * What axe leaves out: the slide's canvas, drawn by tv.css in the
 * dashboard's theme, not the admin tokens. The shared filter bar, the
 * slide tabs and the full screen button around the canvas are chrome
 * since stage 5 (#1302) and are checked.
 */
const SURFACE = ['[data-testid="dashboard-surface"] .studio-canvas'];

/** The canvas the surface draws (masked: its look is tv-safety's). */
const canvas = (page: Page) =>
  page.getByTestId("dashboard-surface").locator(".studio-canvas");

test.describe("dashboard-page", () => {
  pageVariants(
    ["laptop-en-light", "phone-en-light", "tablet-en-dark", "wide-en-dark"],
    (v) => {
      test(`dashboard-page ${v.id}`, async ({ page, context }) => {
        const { surface } = await openDashboardPage(
          page,
          context,
          v,
          (s) => s.dashboards.sales,
          { screens: true },
        );
        // The table has its rows: the surface's height is final.
        await expect(surface.getByRole("cell", { name: "DE" })).toBeVisible();
        await checkBuildPage(page, "dashboard-page", v, {
          unpinned: true,
          mask: [canvas(page)],
          axeExclude: SURFACE,
        });
      });
    },
  );

  pageVariants(["laptop-en-dark", "phone-en-dark"], (v) => {
    test(`dashboard-archived ${v.id}`, async ({ page, context }) => {
      await openDashboardPage(page, context, v, (s) => s.dashboards.archived!, {
        installs: ["updated"],
      });
      await expect(page.getByTestId("archived-note")).toBeVisible();
      await checkBuildPage(page, "dashboard-archived", v, {
        unpinned: true,
        // The dated name in the heading only: the page bar's hidden copy
        // of the title spans the top of the page and would cover the
        // breadcrumb.
        mask: [
          canvas(page),
          page
            .locator(CONTENT)
            .getByRole("heading", { level: 1 })
            .filter({
              hasText: /\((?:archived|archiviert) \d{4}-\d{2}-\d{2}\)/,
            }),
        ],
        axeExclude: SURFACE,
      });
    });
  });

  pageVariants(["tablet-en-light", "phone-en-dark"], (v) => {
    test(`dashboard-viewer ${v.id}`, async ({ page, context }) => {
      const { surface } = await openDashboardPage(
        page,
        context,
        v,
        (s) => s.dashboards.sales,
        { role: "viewer" },
      );
      await expect(surface.getByRole("cell", { name: "DE" })).toBeVisible();
      await checkBuildPage(page, "dashboard-viewer", v, {
        unpinned: true,
        mask: [canvas(page)],
        axeExclude: SURFACE,
      });
    });
  });

  // The slide tabs: a dashboard of three slides, the second
  // hidden from screens, in screen view. The tabs row, the hidden
  // slide's second line and Full screen are pictured and checked; the
  // canvas is masked. Snapped on the surface only: the page's header
  // ("Changed …") counts from the real time of the dashboard's making.
  pageVariants(["laptop-en-dark", "phone-en-light"], (v) => {
    test(`dashboard-slides ${v.id}`, async ({ page, context }) => {
      const { seed } = await openDashboardPage(
        page,
        context,
        v,
        (s) => s.dashboards.sales,
        {},
      );
      const created = await page.request.post(
        `/v1/workspaces/${seed.workspaceId}/dashboards`,
        {
          headers: { origin: ORIGIN },
          data: {
            name: "Lobby",
            slides: ["Welcome", "Numbers", "Team"].map((name, n) => ({
              name,
              ...(n === 1 ? { enabled: false } : {}),
              widgets: [
                {
                  type: "text",
                  x: 0,
                  y: 0,
                  w: 6,
                  h: 2,
                  title: null,
                  text: name,
                  options: { size: "body", align: "start" },
                },
              ],
            })),
          },
        },
      );
      expect(created.status(), await created.text()).toBe(200);
      const { dashboard } = (await created.json()) as {
        dashboard: { id: string };
      };
      await page.goto(
        `/workspaces/${seed.workspaceId}/dashboards/${dashboard.id}`,
      );
      const surface = page.getByTestId("dashboard-surface");
      const tabs = surface.getByRole("tab");
      await hydrated(tabs.first());
      await expect(tabs).toHaveCount(3);
      await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
      await page.waitForLoadState("networkidle");
      await checkBuildPage(page, "dashboard-slides", v, {
        target: surface,
        mask: [canvas(page)],
        axeExclude: SURFACE,
      });
    });
  });
});

// The Templates index: "Start from a template" (five CardLinks
// with what each needs) above "Installed" (a DataTable with the status
// of each install). `templates`: all four installs (an App portfolio up
// to date, a Developer portfolio, one with an update available, standing
// above the table with Review update, and one whose update was carried
// through, its archived name masked): laptop in
// all three engines, tablet, wide and both phones. `templates-needs-
// source`: a workspace with no source and nothing installed (the cards'
// warnings and what to add first, the one line "Nothing installed
// yet"; each card still opens its template). `templates-unread`
// (the name kept): a Developer portfolio install whose stored result
// cannot be read is listed as its own row with a problem beside the App
// portfolio's row, not as a failed list (#1495). 10 baselines.
test.describe("templates", () => {
  const templatesPage = dashboardsEn.templatesPage;
  const cards = (page: Page) =>
    page
      .getByRole("list", { name: templatesPage.start.label })
      .getByRole("link");

  pageVariants(
    [
      "phone-en-light",
      "phone-en-dark",
      "tablet-en-light",
      "laptop-en-light",
      "wide-en-dark",
    ],
    (v) => {
      test(`templates ${v.id}`, async ({ page, context }) => {
        await openBuildPage(
          page,
          context,
          v,
          (s) => `/workspaces/${s.workspaceId}/templates`,
          { installs: ["stores", "developer", "update", "updated"] },
        );
        await expect(cards(page)).toHaveCount(5);
        const table = page.getByRole("table", {
          name: templatesPage.table.label,
        });
        await expect(table.getByRole("row")).toHaveCount(5);
        await hydrated(cards(page).first());
        await checkBuildPage(page, "templates", v, {
          unpinned: true,
          mask: maskArchivedName(page),
        });
      });
    },
  );

  pageVariants(["phone-en-light", "laptop-en-dark"], (v) => {
    test(`templates-needs-source ${v.id}`, async ({ page, context }) => {
      await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/templates`,
      );
      await expect(page.getByText(templatesPage.empty)).toBeVisible();
      await expect(
        cards(page).filter({ hasText: templatesPage.cards.needsSource }),
      ).toHaveCount(4);
      await hydrated(cards(page).first());
      await checkBuildPage(page, "templates-needs-source", v, {
        unpinned: true,
      });
    });
  });

  pageVariants(["tablet-en-dark"], (v) => {
    test(`templates-unread (an unreadable install as its row) ${v.id}`, async ({
      page,
      context,
    }) => {
      const seed = await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/templates`,
        { installs: ["stores", "developer"] },
      );
      // An install whose stored result is not an object: listed as its
      // own row with a problem (#1495).
      const { default: postgres } = await import("postgres");
      const { ownerUrl } = await import("../support/owner-db.ts");
      const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
      try {
        await sql`
          update data_template_installs set result = '"unreadable"'::jsonb
          where workspace_id = ${seed.workspaceId}
            and request_id = ${seed.installs.developer!}`;
      } finally {
        await sql.end({ timeout: 5 });
      }
      await page.reload();
      const table = page.getByRole("table", {
        name: templatesPage.table.label,
      });
      await expect(
        table.getByRole("row", { name: /Developer portfolio/ }),
      ).toContainText(templatesPage.status.problem);
      await expect(page.getByText(templatesPage.unread.developer)).toHaveCount(
        0,
      );
      await hydrated(cards(page).first());
      await checkBuildPage(page, "templates-unread", v);
    });
  });
});

// A goal's save that met someone else's (#1207): the save conflict
// Banner inside the goal flyout, on a phone in German (the longest
// labels at the narrowest width), light, Chromium only: 1 baseline. The
// refusal is the server's answer to a stale version, given here by the
// route (save-conflict-journey.spec.ts makes a real one).
test.describe("save-conflict-goal", () => {
  // Chromium only (pageVariants: a German variant is not checked
  // elsewhere); its checks also at laptop size in German.
  pageVariants(["phone-de-light"], (v) => {
    test(`save-conflict-goal ${v.id}`, async ({ page, context }) => {
      await openBuildPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/goals?goal=${s.goals!.amount}`,
        { goals: true },
      );
      const layer = page.locator('[data-slot="flyout"]');
      await expect(layer).toBeVisible();
      await expect(layer).not.toHaveAttribute("data-starting-style");
      await hydrated(layer);
      await expect(layer).toContainText("620");
      await page.route("**/goals/*", (route) =>
        route.request().method() === "PUT"
          ? route.fulfill({
              status: 409,
              contentType: "application/json",
              body: JSON.stringify({ error: "version_conflict" }),
            })
          : route.fallback(),
      );
      await layer
        .getByRole("textbox", { name: "Name", exact: true })
        .fill("Werbeausgaben DE");
      await layer.getByRole("button", { name: "Ziel speichern" }).click();
      const banner = layer
        .getByRole("alert")
        .filter({ hasText: "Jemand anders hat das inzwischen gespeichert" });
      await expect(banner).toBeFocused();
      await page.mouse.move(0, 0);
      await checkBuildPage(page, "save-conflict-goal", v, { layer });
    });
  });
});

// The Overview, each state in its own variants (18 baselines):
// - "overview", what needs a person (every size and theme): the seed's
//   project with its screens and an App portfolio that offers an update,
//   and one of its sources failing (the warning banner); the cards say
//   "2 of 4 online" with "2 offline" (the TV not seen and the iPad not
//   open, as the Screens page's Offline tile counts), the update on
//   Dashboards and the source to check; the screens with the offline
//   one first and their dashboards' first slides; the six newest
//   dashboards;
// - "overview-healthy": the same project with every screen online,
//   nothing failing, no update (its dashboards are on screens: the first
//   run is over, no "Get started");
// - "overview-get-started": an active project without dashboards in a
//   workspace that has some, with one source (needing attention): the
//   banner, the cards and "Get started" with Connect a source done and
//   Create a dashboard the next step;
// - "overview-new": a brand-new workspace (nothing yet: no row of zeros,
//   Get started alone, Connect a source the next step).
test.describe("overview", () => {
  /** A source of the project whose sign-in failed (needs attention). */
  const failingSource = (seed: BuildWorkspace) =>
    seedFailingSource(seed.workspaceId, seed.projectId);

  /** The seed's offline TV and iPad seen a minute before the clock. */
  async function everyScreenOnline(seed: BuildWorkspace) {
    const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
    try {
      await sql`
        update devices
        set last_seen_at = ${new Date(seed.clock.getTime() - MINUTE)}
        where id in (${seed.screens!.offline}, ${seed.screens!.handheld})
          and workspace_id = ${seed.workspaceId}`;
    } finally {
      await sql.end({ timeout: 5 });
    }
  }

  const overviewPath = (s: BuildWorkspace) => `/workspaces/${s.workspaceId}`;

  /** The page's client parts have hydrated and their times are the browser's. */
  async function ready(page: Page) {
    await hydrated(page.locator(CONTENT).getByTestId("new-dashboard").first());
  }

  forEachPageVariant((v) => {
    test(`overview ${v.id}`, async ({ page, context }) => {
      const seed = await openBuildPage(page, context, v, overviewPath, {
        screens: true,
        installs: ["update"],
      });
      await failingSource(seed);
      await page.reload();
      await expect(page.getByTestId("overview-attention")).toBeVisible();
      const table = page.getByRole("table", {
        name: workspaceEn.workspace.home.screenList.tableLabel,
      });
      await expect(table.getByRole("link")).toHaveCount(4);
      await ready(page);
      await hydrated(table.getByRole("link").first());
      // Taller than the window: Firefox may pin the header's bar.
      await checkBuildPage(page, "overview", v, { unpinned: true });
    });
  });

  pageVariants(["laptop-en-dark", "tablet-en-light", "phone-en-dark"], (v) => {
    test(`overview-healthy ${v.id}`, async ({ page, context }) => {
      const seed = await openBuildPage(page, context, v, overviewPath, {
        screens: true,
      });
      await everyScreenOnline(seed);
      await page.reload();
      await expect(page.getByTestId("overview-screens")).toContainText(
        "4 of 4 online",
      );
      await ready(page);
      await checkBuildPage(page, "overview-healthy", v, { unpinned: true });
    });
  });

  pageVariants(["laptop-en-dark", "tablet-en-dark", "phone-en-light"], (v) => {
    test(`overview-get-started ${v.id}`, async ({ page, context }) => {
      const seed = await openBuildPage(page, context, v, overviewPath, {
        project: "empty",
      });
      // Its one source is added (and needs attention): step 1 is done.
      await failingSource(seed);
      await page.reload();
      await expect(page.getByTestId("get-started")).toBeVisible();
      await expect(page.getByTestId("overview-attention")).toBeVisible();
      await ready(page);
      await checkBuildPage(page, "overview-get-started", v);
    });
  });

  pageVariants(["laptop-en-dark", "phone-en-dark"], (v) => {
    test(`overview-new ${v.id}`, async ({ page, context }) => {
      await openAreaPage(
        page,
        context,
        v,
        async (page, locale) => ({
          ...(await startWorkspace(page, locale)),
          clock: new Date(Math.floor(Date.now() / MINUTE) * MINUTE),
        }),
        (s) => `/workspaces/${s.workspaceId}`,
      );
      await expect(page.getByTestId("get-started")).toBeVisible();
      await ready(page);
      await checkBuildPage(page, "overview-new", v);
    });
  });
});

// The App Portfolio install wizard, on the `storeApps` seed
// (two store sources of thirteen apps, a third whose setup is
// unfinished; build-seed.ts). Seven states, 29 baselines; each but the
// open picker with the light English phone (axe and the 320 px check)
// and a laptop. The empty state (no store source) has no page baseline:
// the gallery covers EmptyState and templates-journey asserts it.
// - "stores-wizard-sources": Sources: the name, the three sources (the
//   unfinished one with its reason and "Finish setting up"), Refresh
//   apps, Continue (7).
// - "stores-wizard-scope": Scope set to one app, the app chosen, the
//   picker closed: Stepper, heading, the choice and its help (2).
// - "stores-wizard-products": Products after "Link “Focus” across
//   stores" and a second, empty link: suggestions, both link Cards (7).
// - "stores-wizard-products-picker": that second link's picker open,
//   choosing apps: the first link's apps listed but not choosable
//   (laptop, dark: 1; the gallery checks the picker at every size).
// - "stores-wizard-review": Review with the Focus link: every choice, the
//   warning for more than 11 products on the Slides row, what creating
//   it does, "How the numbers are counted" open (7).
// - "stores-wizard-review-missing": Review with a link left without a
//   name or apps: "Before you create it" names both, Create disabled (2).
// - "stores-wizard-done": Done after the install: ready, the apps on the
//   overview only before the ways on, Install another (3).
test.describe("stores-wizard", () => {
  const i = dashboardsEn.storeInstall;
  const wizardPath = (s: BuildWorkspace) =>
    `/workspaces/${s.workspaceId}/dashboards/stores`;
  const next = (page: Page) =>
    page.getByRole("button", { name: i.footer.continue, exact: true });
  /** Through the footer to `step` (scope, products or review). */
  async function walk(page: Page, steps: readonly string[]) {
    for (const step of steps) {
      await next(page).click();
      await expect(page).toHaveURL(new RegExp(`\\?step=${step}$`));
      // Rendered, not only written: the next press is on this step.
      await expect(page.getByTestId("store-install")).toHaveAttribute(
        "data-step",
        step,
      );
      // The person reads the step before its action (usePressGate).
      if (step === "products" || step === "review")
        await page.waitForTimeout(PRESS_SETTLE_MS);
    }
  }
  const linkFocus = (page: Page) =>
    page
      .getByRole("button", {
        name: fill(i.products.suggestion, { name: "Focus" }),
      })
      .click();

  pageVariants(
    [
      "phone-en-light",
      "phone-en-dark",
      "tablet-en-dark",
      "laptop-en-light",
      "wide-en-light",
    ],
    (v) => {
      test(`stores-wizard-sources ${v.id}`, async ({ page, context }) => {
        await openBuildPage(page, context, v, wizardPath, { storeApps: true });
        await expect(
          page.getByRole("checkbox", { name: /^Play studio/ }),
        ).toBeDisabled();
        await hydrated(next(page));
        await checkBuildPage(page, "stores-wizard-sources", v, {
          wizard: true,
        });
      });
    },
  );

  pageVariants(["phone-en-light", "laptop-en-dark"], (v) => {
    test(`stores-wizard-scope ${v.id}`, async ({ page, context }) => {
      await openBuildPage(page, context, v, wizardPath, { storeApps: true });
      await hydrated(next(page));
      await walk(page, ["scope"]);
      await page
        .getByRole("radio", { name: new RegExp(`^${i.scope.single}`) })
        .check();
      await page.getByRole("combobox", { name: i.scope.app }).click();
      const list = page.getByRole("listbox");
      await expect(list.getByRole("option")).toHaveCount(13);
      await list
        .getByRole("option", { name: /^Habits/ })
        .first()
        .click();
      await expect(list).toHaveCount(0);
      await checkBuildPage(page, "stores-wizard-scope", v, { wizard: true });
    });
  });

  pageVariants(
    [
      "phone-en-light",
      "phone-en-dark",
      "tablet-en-light",
      "laptop-en-light",
      "wide-en-dark",
    ],
    (v) => {
      test(`stores-wizard-products ${v.id}`, async ({ page, context }) => {
        await openBuildPage(page, context, v, wizardPath, { storeApps: true });
        await hydrated(next(page));
        await walk(page, ["scope", "products"]);
        await linkFocus(page);
        await page.getByRole("button", { name: i.products.add }).click();
        await expect(
          page.getByRole("combobox", { name: i.products.apps }),
        ).toHaveCount(2);
        await checkBuildPage(page, "stores-wizard-products", v, {
          wizard: true,
        });
      });
    },
  );

  pageVariants(["laptop-en-dark"], (v) => {
    test(`stores-wizard-products-picker ${v.id}`, async ({ page, context }) => {
      await openBuildPage(page, context, v, wizardPath, { storeApps: true });
      await hydrated(next(page));
      await walk(page, ["scope", "products"]);
      await linkFocus(page);
      await page.getByRole("button", { name: i.products.add }).click();
      await page
        .getByRole("combobox", { name: i.products.apps })
        .last()
        .click();
      const list = page.getByRole("listbox");
      // Focus in both stores is the first link's: listed, not choosable.
      await expect(
        list.getByRole("option", { name: /^Focus/, disabled: true }),
      ).toHaveCount(2);
      await checkBuildPage(page, "stores-wizard-products-picker", v, {
        layer: list,
      });
    });
  });

  pageVariants(
    [
      "phone-en-light",
      "phone-en-dark",
      "tablet-en-dark",
      "laptop-en-light",
      "wide-en-dark",
    ],
    (v) => {
      test(`stores-wizard-review ${v.id}`, async ({ page, context }) => {
        await openBuildPage(page, context, v, wizardPath, { storeApps: true });
        await hydrated(next(page));
        await walk(page, ["scope", "products"]);
        await linkFocus(page);
        await walk(page, ["review"]);
        await page.getByText(i.review.definitions).click();
        await expect(
          page.getByText(fill(i.review.tooManyApps, { count: 12 })),
        ).toBeVisible();
        await checkBuildPage(page, "stores-wizard-review", v, { wizard: true });
      });
    },
  );

  pageVariants(["phone-en-light", "laptop-en-dark"], (v) => {
    test(`stores-wizard-review-missing ${v.id}`, async ({ page, context }) => {
      await openBuildPage(page, context, v, wizardPath, { storeApps: true });
      await hydrated(next(page));
      await walk(page, ["scope", "products"]);
      await page.getByRole("button", { name: i.products.add }).click();
      await walk(page, ["review"]);
      await expect(
        page.getByRole("group", { name: i.review.issues }).getByRole("link"),
      ).toHaveCount(2);
      await checkBuildPage(page, "stores-wizard-review-missing", v, {
        wizard: true,
      });
    });
  });

  pageVariants(["phone-en-light", "tablet-en-light", "laptop-en-dark"], (v) => {
    test(`stores-wizard-done ${v.id}`, async ({ page, context }) => {
      test.setTimeout(120_000);
      await openBuildPage(page, context, v, wizardPath, { storeApps: true });
      await hydrated(next(page));
      await walk(page, ["scope", "products", "review"]);
      await page.getByRole("button", { name: i.footer.create }).click();
      await expect(page).toHaveURL(/\?step=done$/, { timeout: 90_000 });
      await expect(page.getByRole("link", { name: i.done.open })).toBeVisible();
      await checkBuildPage(page, "stores-wizard-done", v, { wizard: true });
    });
  });
});

// The Developer Portfolio install wizard: `developer-wizard-
// sources` (the name and four sources: Railway in the seed's project,
// PostHog and Vercel without one, an HTTP check still being set up with
// its reason, chip and "Finish setting up"), laptop in all three
// engines, tablet, wide and both phones; `developer-wizard-review` (the
// choices, the project's slide, what creating it does), laptop dark and
// phone light; `developer-wizard-done` (made: Open dashboard, Add
// products, Install another), tablet light. The empty state (no source)
// has no baseline: the journeys and the gallery cover it. 10 baselines.
test.describe("developer-wizard", () => {
  const d = dashboardsEn.developerInstall;
  /** Four developer sources, as set up by a sync (no network). */
  async function sources(seed: { workspaceId: string; projectId: string }) {
    const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
    try {
      for (const [connector, name, pending, project, resources] of [
        ["railway", "Railway team", false, seed.projectId, 3],
        ["posthog", "PostHog EU", false, null, 1],
        ["vercel", "Vercel", false, null, 2],
        ["http-check", "Uptime checks", true, null, 0],
      ] as const) {
        const [row] = await sql<{ id: string }[]>`
          insert into connections
            (workspace_id, connector_id, name, setup_pending, project_id)
          values (${seed.workspaceId}, ${connector}, ${name}, ${pending},
            ${project})
          returning id`;
        for (let at = 0; at < resources; at++)
          await sql`insert into connection_resources
              (connection_id, workspace_id, resource_id, name, kind)
            values (${row!.id}, ${seed.workspaceId}, ${`${connector}-${at}`},
              ${`service-${at}`}, 'project')`;
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }
  async function open(page: Page, context: BrowserContext, v: Variant) {
    const seed = await openBuildPage(
      page,
      context,
      v,
      (s) => `/workspaces/${s.workspaceId}/templates`,
    );
    await sources(seed);
    await page.goto(
      `${ORIGIN}/workspaces/${seed.workspaceId}/dashboards/developer`,
    );
    const frame = page.getByTestId("developer-install");
    await expect(frame.getByRole("checkbox")).toHaveCount(4);
    const next = frame.getByRole("button", {
      name: d.footer.continue,
      exact: true,
    });
    await hydrated(next);
    return { frame, next };
  }

  pageVariants(
    [
      "phone-en-light",
      "phone-en-dark",
      "tablet-en-dark",
      "laptop-en-light",
      "wide-en-light",
    ],
    (v) => {
      test(`developer-wizard-sources ${v.id}`, async ({ page, context }) => {
        await open(page, context, v);
        await checkBuildPage(page, "developer-wizard-sources", v, {
          unpinned: true,
        });
      });
    },
  );

  pageVariants(["phone-en-light", "laptop-en-dark"], (v) => {
    test(`developer-wizard-review ${v.id}`, async ({ page, context }) => {
      const { frame, next } = await open(page, context, v);
      await page.waitForTimeout(PRESS_SETTLE_MS);
      await next.click();
      await expect(
        page.getByRole("heading", { name: d.review.title }),
      ).toBeVisible();
      await expect(frame.getByText("Railway team (Railway)")).toBeVisible();
      await checkBuildPage(page, "developer-wizard-review", v, {
        unpinned: true,
      });
    });
  });

  pageVariants(["tablet-en-light"], (v) => {
    test(`developer-wizard-done ${v.id}`, async ({ page, context }) => {
      const { frame, next } = await open(page, context, v);
      await page.waitForTimeout(PRESS_SETTLE_MS);
      await next.click();
      const create = frame.getByRole("button", {
        name: d.footer.create,
        exact: true,
      });
      await expect(create).toBeVisible();
      await page.waitForTimeout(PRESS_SETTLE_MS);
      await create.click();
      const dashboard = page.getByRole("link", { name: d.done.open });
      await expect(dashboard).toBeVisible({ timeout: 90_000 });
      await hydrated(dashboard);
      await checkBuildPage(page, "developer-wizard-done", v);
    });
  });
});

// An installed App Portfolio: its Apps tab (the sources, one
// more ticked, Review changes ready) and its Identity tab (the products'
// icon, paid or free and website, a suggested website under a row), on
// the "stores" install with its apps (installApps). Pickers closed.
test.describe("installed-app-portfolio", () => {
  const p = dashboardsEn.installedPortfolio;
  const installedPath = (tab: "apps" | "identity") => (s: BuildWorkspace) =>
    installedAppPortfolioHref(s.workspaceId, s.installs.stores!, tab);
  const seed = { installs: ["stores"], installApps: true } as const;

  forEachPageVariant((v) => {
    test(`install-apps ${v.id}`, async ({ page, context }) => {
      await openBuildPage(page, context, v, installedPath("apps"), seed);
      const second = page.getByRole("checkbox", { name: /^Second Play/ });
      await hydrated(second);
      await second.check();
      await expect(
        page.getByRole("button", { name: p.apps.review }),
      ).toBeEnabled();
      await checkBuildPage(page, "install-apps", v, { unpinned: true });
    });
  });

  forEachPageVariant((v) => {
    test(`install-identity ${v.id}`, async ({ page, context }) => {
      await openBuildPage(page, context, v, installedPath("identity"), seed);
      const table = page.getByRole("table", { name: p.identity.table });
      await expect(table.getByRole("row")).toHaveCount(6);
      await expect(table.locator("img")).toHaveCount(1);
      await expect(
        table
          .locator("img")
          .evaluate((img) => (img as HTMLImageElement).complete),
      ).resolves.toBe(true);
      await hydrated(page.getByRole("button", { name: p.identity.save }));
      await checkBuildPage(page, "install-identity", v, { unpinned: true });
    });
  });
});

// A Developer Portfolio's products, on a Developer portfolio of
// four sources (Railway, Vercel, HTTP checks, PostHog) with two products
// linked through the API: "Focus" (a service, a site, a check and a
// PostHog project) and "Blog" (a service and a site; no check, no
// analytics: "None"). `developer-products`: the table, the third and
// fourth source columns giving way first on narrow screens, laptop in all
// three engines, both themes at laptop and phone, tablet light (7).
// `product-flyout`: Change Focus (`?product=<id>`), each source's picker
// closed on what it has, laptop in all three engines and dark, tablet
// dark, phone light (6). `developer-products-decision`: in German, after
// Unlink Blog when the update's apply is refused (409 version_conflict,
// given here by the route): the one Banner with
// its "Open the update" and Last change with the stopped update and its
// way forward; laptop light, Chromium (1, in place of the wide image).
// The empty list has no baseline (the journey and the gallery cover it).
// 14 baselines.
test.describe("developer-products", () => {
  async function open(
    page: Page,
    context: BrowserContext,
    v: Variant,
    query = (_ids: Record<string, string>) => "",
  ) {
    const seed = await openBuildPage(
      page,
      context,
      v,
      (s) => `/workspaces/${s.workspaceId}/templates`,
    );
    const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
    const connections: string[] = [];
    try {
      for (const [connector, name, resources] of [
        ["railway", "Railway team", ["focus-api", "blog-api"]],
        ["vercel", "Vercel team", ["focus-web", "blog-web"]],
        ["http-check", "Uptime checks", ["Focus status"]],
        ["posthog", "PostHog EU", ["Focus app"]],
      ] as const) {
        const [row] = await sql<{ id: string }[]>`
          insert into connections
            (workspace_id, connector_id, name, setup_pending)
          values (${seed.workspaceId}, ${connector}, ${name}, false)
          returning id`;
        connections.push(row!.id);
        for (const [at, resource] of resources.entries())
          await sql`insert into connection_resources
              (connection_id, workspace_id, resource_id, name, kind)
            values (${row!.id}, ${seed.workspaceId}, ${`${connector}-${at}`},
              ${resource}, 'project')`;
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
    const requestId = crypto.randomUUID();
    const base = `/v1/workspaces/${seed.workspaceId}/dashboard-templates/developer`;
    const installed = await page.request.post(base, {
      headers: { origin: ORIGIN },
      data: {
        requestId,
        name: "Developer portfolio",
        connections,
        links: [],
      },
      timeout: 90_000,
    });
    expect(installed.status(), await installed.text()).toBe(200);
    const products = `${base}/installs/${requestId}/products`;
    const ids: Record<string, string> = {};
    for (const [name, picks] of [
      [
        "Focus",
        [
          [0, 0],
          [1, 0],
          [2, 0],
          [3, 0],
        ],
      ],
      [
        "Blog",
        [
          [0, 1],
          [1, 1],
        ],
      ],
    ] as const) {
      const { tables } = await read<{ tables: unknown }>(page, products);
      const projectId = crypto.randomUUID();
      ids[name] = projectId;
      const linked = await page.request.put(products, {
        headers: { origin: ORIGIN },
        data: {
          tables,
          create: { projectId, name },
          link: picks.map(([source, at]) => ({
            connectionId: connections[source]!,
            resourceId: `${["railway", "vercel", "http-check", "posthog"][source]}-${at}`,
            projectId,
            from: null,
          })),
        },
      });
      expect(linked.status(), await linked.text()).toBe(200);
    }
    await page.goto(
      `${ORIGIN}/workspaces/${seed.workspaceId}/dashboards/developer/products/${requestId}${query(ids)}`,
    );
    // With a flyout open the table is behind it, out of the roles' reach.
    if (query(ids)) return;
    const p = (
      v.locale === "de"
        ? (await import("../../apps/web/src/messages/dashboards/de.ts"))
            .dashboardsDe
        : dashboardsEn
    ).developerProducts;
    const table = page.getByRole("table", { name: p.tableLabel });
    await expect(table.getByRole("row")).toHaveCount(3);
    await hydrated(
      table.getByRole("button", {
        name: fill(p.menuLabel, { name: "Blog" }),
      }),
    );
  }

  pageVariants(
    [
      "phone-en-light",
      "phone-en-dark",
      "tablet-en-light",
      "laptop-en-light",
      "laptop-en-dark",
    ],
    (v) => {
      test(`developer-products ${v.id}`, async ({ page, context }) => {
        await open(page, context, v);
        await checkBuildPage(page, "developer-products", v);
      });
    },
  );

  pageVariants(
    ["phone-en-light", "tablet-en-dark", "laptop-en-light", "laptop-en-dark"],
    (v) => {
      test(`product-flyout ${v.id}`, async ({ page, context }) => {
        await open(page, context, v, (ids) => `?product=${ids.Focus}`);
        const layer = page.getByTestId("product-flyout");
        await expect(layer).toBeVisible();
        await expect(layer).not.toHaveAttribute("data-starting-style");
        await hydrated(layer.getByRole("combobox").first());
        await checkBuildPage(page, "product-flyout", v, { layer });
      });
    },
  );

  test.describe("decision", () => {
    // Chromium only (a German variant); its checks also in dark and on
    // the light phone, in German.
    pageVariants(["laptop-de-light"], (v) => {
      test(`developer-products-decision ${v.id}`, async ({ page, context }) => {
        const { dashboardsDe } =
          await import("../../apps/web/src/messages/dashboards/de.ts");
        const d = dashboardsDe.developerProducts;
        // The update's apply refused (409 version_conflict): the row stops.
        await page.route(
          /\/dashboard-templates\/developer\/installs\/[^/]+\/update$/,
          (route) =>
            route.request().method() === "POST"
              ? route.fulfill({
                  status: 409,
                  contentType: "application/json",
                  body: JSON.stringify({ error: "version_conflict" }),
                })
              : route.fallback(),
        );
        await open(page, context, v);
        const menu = page.getByRole("button", {
          name: fill(d.menuLabel, { name: "Blog" }),
        });
        await menu.click();
        await page
          .getByRole("menuitem", { name: d.unlink, exact: true })
          .click();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { name: d.unlinkConfirm, exact: true })
          .click();
        const last = page.getByRole("region", { name: d.lastChange.title });
        await expect(last).toContainText(d.lastChange.conflict, {
          timeout: MINUTE,
        });
        await expect(page.getByTestId("products-decision")).toBeVisible();
        await expect(
          page.getByRole("table", { name: d.tableLabel }).getByRole("row"),
        ).toHaveCount(2);
        await checkBuildPage(page, "developer-products-decision", v);
      });
    });
  });
});
