import { expect, test } from "@playwright/test";

import { salesEu } from "../fixtures/journey.ts";
import {
  addModelTable,
  createNew,
  itemFlyout,
  newModelItem,
} from "../support/data-page.ts";
import { labels } from "../support/labels.ts";
import { seedReferenceTable } from "../support/session.ts";
import { seedDataWorkspace } from "../visual/data-seed.ts";
import { watchDevErrors } from "./dev-check.ts";

/*
 * The Data area in `next dev` (#1241): the Connected list, a source's
 * page (its header with actions), Data & measures with a new model (an
 * editor page), a measure's flyout, and Back.
 */
test("Data: Connected, a source, a new model, its measure flyout, Back", async ({
  page,
}) => {
  const t = labels("en");
  const check = watchDevErrors(page);
  const seed = await seedDataWorkspace(page, { locale: "en", runs: false });
  await seedReferenceTable(page, seed.workspaceId, salesEu);
  const base = `/workspaces/${seed.workspaceId}`;

  await page.goto(`${base}/sources`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check.healthy("Connected");

  await page
    .getByRole("link", { name: new RegExp("^" + seed.names.failing) })
    .first()
    .click();
  await expect(page).toHaveURL(/\/connections\//);
  await expect(
    page.getByRole("heading", { level: 1, name: seed.names.failing }),
  ).toBeVisible();
  await check.healthy("a source's page");

  await page.goBack();
  await expect(page).toHaveURL(`${base}/sources`);
  await check.healthy("Back to Connected");

  await page.goto(`${base}/data`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check.healthy("Data & measures");
  await createNew(page, t, "model");
  await expect(
    page.getByRole("textbox", { name: t.modelName, exact: true }),
  ).toBeVisible();
  await check.healthy("a new model");
  await addModelTable(page, t, salesEu.name);
  await newModelItem(page, t, "measure");
  await expect(itemFlyout(page)).toBeVisible();
  await check.healthy("a measure's flyout");
  await page.keyboard.press("Escape");
  await expect(itemFlyout(page)).toHaveCount(0);
  await check.healthy("the flyout closed");
});
