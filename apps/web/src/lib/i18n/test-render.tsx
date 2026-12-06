import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

import type { Locale } from "@netrics/domain";

import { ViewerTimeZoneProvider } from "../viewer-time-zone";

import { WEB_CATALOGS } from "./catalogs";
import { I18nProvider } from "./client";

/**
 * For tests: a component's static markup under an I18nProvider in the
 * given language, as the root layout provides it. Clocks show
 * `viewerTimeZone` (the viewer's zone, #736; UTC unless given), whatever
 * the machine's zone is.
 */
export function renderI18n(
  ui: ReactNode,
  locale: Locale = "en",
  viewerTimeZone = "UTC",
): string {
  return renderToStaticMarkup(
    <I18nProvider locale={locale} messages={WEB_CATALOGS[locale]}>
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
      <I18nProvider locale={locale} messages={WEB_CATALOGS[locale]}>
        {ui}
      </I18nProvider>,
    ),
  );
  // Effects, focus and Base UI's open transition.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  return {
    async unmount() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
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
