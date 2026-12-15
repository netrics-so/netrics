import { expect, test, type Page } from "@playwright/test";

import { screensEn } from "../../apps/web/src/messages/screens/en.ts";
import { hydrated } from "../support/hydrated.ts";
import { fill } from "../support/labels.ts";
import { CONTENT } from "./area-page.ts";
import { checkBuildPage, openBuildPage } from "./build-page.ts";
import {
  seedBuildWorkspace,
  type BuildSeedOptions,
  type BuildWorkspace,
} from "./build-seed.ts";
import { forEachPageVariant } from "./variants.ts";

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

// Themes (Task 19): the seeded custom theme "Signal" (from netrics Dark,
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

// Screens (Task 10): the seed's five screens, the revoked one only under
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

// Goals (Task 18): the seeded goals (reached, in progress, no data, and an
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

// Screen flyout (Task 11): the wall screen with the long name, on Sales
// and fixed to the country DE, its flyout open over the list: the name
// in the title (wrapped), "Online · Apple TV" under it, the slide's
// thumbnail as its icon, Health, the settings (Mode a fixed Screen view
// on an Apple TV, with the reason), and "Limit what this screen shows"
// with Country ticked and DE chosen, scrolled into sight; Revoke screen,
// Cancel and Save in the footer. The day it was paired is the seed's
// own: masked.
test.describe("screen-flyout", () => {
  forEachPageVariant((v) => {
    test(`screen-flyout ${v.id}`, async ({ page, context }) => {
      const seed = await openBuildPage(
        page,
        context,
        v,
        (s) =>
          `/workspaces/${s.workspaceId}/screens?screen=${s.screens!.scoped}`,
        { screens: true },
      );
      const filter = seed.names.filter!;
      const flyout = page.getByRole("dialog", {
        name: seed.names.screenScoped,
      });
      await expect(flyout).toBeVisible();
      const country = flyout.getByRole("checkbox", {
        name: filter,
        exact: true,
      });
      await expect(country).toBeChecked();
      await hydrated(country);
      await expect(
        flyout.getByRole("combobox", {
          name: fill(screensEn.screens.flyout.scopeValues, { name: filter }),
        }),
      ).toHaveText("DE");
      // The limit in sight, the screen's point in this state: the body
      // scrolled to its end (only the body: scrollIntoView would also
      // move the flyout's clipped frame and its header out of sight).
      const body = await country.evaluateHandle((element) => {
        let node = element.parentElement;
        while (node && !/(auto|scroll)/.test(getComputedStyle(node).overflowY))
          node = node.parentElement;
        return node!;
      });
      await body.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      // The day it was paired is the seed's own: masked where it shows
      // (a mask over a part scrolled out of sight would be drawn anyway).
      const paired = flyout
        .locator("dl > div")
        .filter({
          has: page.getByText(screensEn.screens.flyout.paired, {
            exact: true,
          }),
        })
        .locator("dd");
      const pairedShown = await paired.evaluate((element, node) => {
        const box = element.getBoundingClientRect();
        const frame = (node as Element).getBoundingClientRect();
        return box.bottom > frame.top && box.top < frame.bottom;
      }, body);
      await checkBuildPage(page, "screen-flyout", v, {
        layer: flyout,
        mask: pairedShown ? [paired] : [],
      });
    });
  });
});
