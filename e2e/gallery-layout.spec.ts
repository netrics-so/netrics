import { expect, test } from "@playwright/test";

import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";

/*
 * The gallery's own layout: from 1,020 px its sections stand two to a
 * row, each as tall as its own content, not stretched to the taller
 * section beside it (its picture would hold an empty band).
 */

test("each gallery section is as tall as its content, also beside a taller one", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  const gaps = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "section[data-testid^=gallery-]",
      ),
    ]
      .filter((section) => section.getBoundingClientRect().height > 0)
      .map((section) => {
        // The lowest of its children in the flow (not a fixed or
        // absolute one, such as the notifications' phone bar).
        const bottom = Math.max(
          ...[...section.children]
            .filter((child) => {
              const position = getComputedStyle(child).position;
              return position !== "fixed" && position !== "absolute";
            })
            .map((child) => child.getBoundingClientRect().bottom),
        );
        const padding = parseFloat(getComputedStyle(section).paddingBottom);
        return {
          name: section.dataset.testid,
          gap: Math.round(
            section.getBoundingClientRect().bottom - bottom - padding,
          ),
        };
      })
      .filter(({ gap }) => gap > 1),
  );
  expect(gaps).toEqual([]);
});
