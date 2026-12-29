import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

import type { Locale } from "@netrics/domain";

import { ViewerTimeZoneProvider } from "../viewer-time-zone";

import { I18nProvider } from "./client";
import { GALLERY_CATALOGS } from "./gallery-catalogs";

/**
 * For tests: a component's static markup under an I18nProvider in the
 * given language, every string included (the gallery's too, as /gallery
 * provides them). Clocks show
 * `viewerTimeZone` (the viewer's zone, #736; UTC unless given), whatever
 * the machine's zone is.
 */
export function renderI18n(
  ui: ReactNode,
  locale: Locale = "en",
  viewerTimeZone = "UTC",
): string {
  return renderToStaticMarkup(
    <I18nProvider locale={locale} messages={GALLERY_CATALOGS[locale]}>
      <ViewerTimeZoneProvider zone={viewerTimeZone}>
        {ui}
      </ViewerTimeZoneProvider>
    </I18nProvider>,
  );
}

/**
 * For tests in a DOM (`// @vitest-environment jsdom`): mounts `ui` under
 * an I18nProvider and lets its effects run. Layers (the confirmation
 * dialog, menus) render into a portal on the client only, so their static
 * markup is empty: query document.body instead. `unmount` it after each
 * test.
 */
export async function mountI18n(
  ui: ReactNode,
  locale: Locale = "en",
): Promise<{ unmount(): Promise<void> }> {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <I18nProvider locale={locale} messages={GALLERY_CATALOGS[locale]}>
        {ui}
      </I18nProvider>,
    ),
  );
  // Effects, focus and Base UI's open transition.
  await settled();
  return {
    async unmount() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

/**
 * The real timer, as the module found it: a test that fakes the timers
 * (vi.useFakeTimers) still waits real frames here.
 */
const realTimeout = globalThis.setTimeout.bind(globalThis);

/** About one frame of the page, then the tasks it queued. */
function frame(): Promise<void> {
  return new Promise((resolve) => {
    realTimeout(() => realTimeout(resolve, 0), 16);
  });
}

/**
 * For tests in a DOM: waits, inside `act`, until the page has settled: a
 * whole frame passes with no change to the DOM or the focus and no
 * transition running (Base UI's `data-starting-style` and
 * `data-ending-style`), after at least two frames. A condition, not a
 * fixed sleep: effects, focus moves (Base UI's run in a frame) and open
 * transitions are done when it returns. Bounded by `limit` frames for a
 * page that keeps changing (a clock): then it returns false, having
 * waited that long. A test that relies on the page settling asserts the
 * result (`expect(await settled()).toBe(true)`); one whose page animates
 * for ever waits on a condition of its own instead.
 */
export async function settled(limit = 40): Promise<boolean> {
  let changed = false;
  const observer = new MutationObserver(() => {
    changed = true;
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  try {
    for (let i = 0; i < limit; i++) {
      const focus = document.activeElement;
      await act(async () => {
        await frame();
      });
      const moving =
        document.querySelector("[data-starting-style], [data-ending-style]") !==
        null;
      if (i > 0 && !changed && !moving && focus === document.activeElement)
        return true;
      changed = false;
    }
    return false;
  } finally {
    observer.disconnect();
  }
}

/**
 * For tests: runs `render` as if the machine were in `zone` (process.env.TZ,
 * which the runtime's default zone follows), then restores the machine's.
 * A server render and the browser's first render must not depend on it
 * (#749).
 */
export function inMachineZone<T>(zone: string, render: () => T): T {
  const saved = process.env.TZ;
  process.env.TZ = zone;
  try {
    return render();
  } finally {
    if (saved === undefined) delete process.env.TZ;
    else process.env.TZ = saved;
  }
}
