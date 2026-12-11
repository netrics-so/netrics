import type { Page } from "@playwright/test";

import { hydrated } from "./hydrated.ts";
import { gotoReady } from "./ready.ts";

/**
 * Add source's wizard has its browser render: React has hydrated its
 * frame. gotoReady waits for the shell only, and the page hydrates in its
 * own Suspense boundary (loading.tsx); before this, a click on a step
 * link is a full page load and a submit a native GET of the form.
 */
export async function addSourceReady(page: Page): Promise<void> {
  await hydrated(page.getByTestId("add-source"));
}

/** Opens Add source at `url` and waits for its browser render. */
export async function openAddSource(page: Page, url: string): Promise<void> {
  await gotoReady(page, url);
  await addSourceReady(page);
}
