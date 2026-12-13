import { test } from "@playwright/test";

import { dataDe } from "../apps/web/src/messages/data/de.ts";
import { dataEn } from "../apps/web/src/messages/data/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import {
  expectLongestTimesFit,
  expectSteadyOnHydration,
} from "./support/first-paint.ts";
import type { Locale } from "./support/labels.ts";
import { seedDataWorkspace } from "./visual/data-seed.ts";

/**
 * Lists do not jump when the page hydrates (#1140): every table with a
 * relative time has the same row heights and column widths in the
 * server's render and in the browser's, at desktop, laptop and phone
 * widths, and no relative time wraps onto a second line. The server
 * says the same words the browser will (RelativeTime, lib/request-time).
 * The tables: the Connected list ("Last success", "Next sync"), Sync
 * health ("Started"), Preparations and Models ("Updated"), a source's
 * Overview recent runs (a time as the first column) and its Sync tab's
 * runs. And every column of times holds the longest words a time can
 * say there, in the page's language.
 */

const WIDTHS = [1280, 1024, 375] as const;

const captions = (locale: Locale) => {
  const sources = (locale === "de" ? sourcesDe : sourcesEn)
    .sources as typeof sourcesEn.sources;
  const data = (locale === "de" ? dataDe : dataEn).data as typeof dataEn.data;
  return {
    connected: sources.connectedList.tableLabel,
    sync: sources.syncHealth.tableLabel,
    preparations: data.list.tabs.preparations,
    models: data.list.tabs.models,
    recentRuns: sources.connectionPage.runs.tableLabel,
    connectionRuns: sources.connectionPage.sync.runsTableLabel,
  };
};

for (const width of WIDTHS) {
  test(`every table with a relative time keeps its rows and columns through hydration at ${width} px`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    const locale = testInfo.project.name as Locale;
    const caption = captions(locale);
    const seed = await seedDataWorkspace(page, {
      locale,
      connected: true,
      data: true,
      preparation: true,
    });
    await page.setViewportSize({ width, height: 900 });
    const base = `/workspaces/${seed.workspaceId}`;
    const source = `${base}/connections/${seed.connectionIds!.failing}`;
    for (const [url, label] of [
      [`${base}/sources`, caption.connected],
      [`${base}/sync`, caption.sync],
      [`${base}/data?section=preparations`, caption.preparations],
      [`${base}/data?section=models`, caption.models],
      [source, caption.recentRuns],
      [`${source}?tab=sync`, caption.connectionRuns],
    ] as const) {
      await expectSteadyOnHydration(page, url, label);
      if (width === 1280) await expectLongestTimesFit(page, label);
    }
  });
}
