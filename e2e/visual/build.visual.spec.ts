import { expect, test } from "@playwright/test";

import { seedBuildWorkspace, type BuildWorkspace } from "./build-seed.ts";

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

/** What a state counts on: the seed's names and how many of each. */
const shape = (seed: BuildWorkspace) => ({
  names: seed.names,
  dashboards: Object.values(seed.dashboards).filter(Boolean).length,
  screens: Object.values(seed.screens ?? {}).length,
  goals: Object.values(seed.goals ?? {}).length,
});

test("the build seed is the same twice", async ({ page }) => {
  test.setTimeout(180_000);
  const options = {
    screens: true,
    goals: true,
    theme: true,
    installs: ["stores", "developer", "update"],
  } as const;
  const first = await seedBuildWorkspace(page, options);
  const second = await seedBuildWorkspace(page, options);
  expect(second.workspaceId).not.toBe(first.workspaceId);
  expect(shape(second)).toEqual(shape(first));
  expect(shape(first)).toMatchObject({ dashboards: 4, screens: 5, goals: 3 });
});
