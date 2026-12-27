import { vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import type { StudioLoad } from "../../context/studio-load";
import { widgetTargetId } from "../../shared/studio-targets";
import { byRole } from "@/test/roles";

import {
  ID,
  click,
  inspector,
  mountStudio,
  settle,
  testDashboard,
  testLoad,
} from "../test-studio";

/*
 * For the family tests of Task 17 (web UI redesign, stage 5): the real
 * Studio on one widget, selected, on one of its tabs, and that tab's
 * panel. Each test file mocks `next/navigation` itself and stubs the
 * browser (`stubStudioBrowser`) in its beforeEach.
 */

/** The Studio on `widget`, selected, on `tab`; returns the unmount. */
export async function openOn(
  widget: DashboardWidget,
  tab: "Content" | "Data" | "Style",
  load: Partial<StudioLoad> = {},
  locale: "en" | "de" = "en",
): Promise<() => Promise<void>> {
  const { unmount } = await mountStudio(
    testDashboard([{ id: ID(2), widgets: [widget] }]),
    testLoad(load),
    locale,
  );
  await settle(20);
  await click(document.getElementById(widgetTargetId(widget.id))!);
  await click(byRole("tab", new RegExp(`^${tab}`), inspector()));
  return unmount;
}

/** The open tab's panel. */
export const tabPanel = () =>
  inspector().querySelector<HTMLElement>(
    '[role="tabpanel"]:not([hidden]):not([data-hidden])',
  )!;

/** The Studio's bar. */
export const studioBar = () =>
  document.querySelector<HTMLElement>('[data-testid="studio-bar"]')!;

/** Captures the body of each save (PUT) the Studio sends. */
export function captureSaves(): string[] {
  const sent: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PUT") sent.push(String(init.body));
      return new Response("{}", { status: 503 });
    }),
  );
  return sent;
}
