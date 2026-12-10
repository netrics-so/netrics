// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { commonDe } from "@/messages/common/de";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";

import {
  DataRouteError,
  DataRouteNoAccess,
  DataRouteNotFound,
} from "./route-states";

const t = workspaceEn.workspace.routeStates;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const state = () => document.querySelector('[data-slot="page-state"]');
const title = () =>
  document.querySelector<HTMLElement>('[data-slot="page-state-title"]');

describe("DataRouteError", () => {
  it("says what failed as the page's heading, with Try again and the reference", async () => {
    const reset = vi.fn();
    ({ unmount } = await mountI18n(
      <DataRouteError reset={reset} digest="2741936512" />,
    ));
    expect(state()?.getAttribute("data-kind")).toBe("error");
    expect(title()?.tagName).toBe("H1");
    expect(title()?.textContent).toBe(t.errorTitle);
    expect(
      document.querySelector('[data-slot="page-state-detail"]')?.textContent,
    ).toBe(`${t.errorDetailLabel} 2741936512`);
    const retry = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === t.retry,
    );
    act(() => retry?.click());
    expect(reset).toHaveBeenCalledOnce();
  });

  it("has no reference line without a digest", async () => {
    ({ unmount } = await mountI18n(<DataRouteError reset={() => {}} />));
    expect(
      document.querySelector('[data-slot="page-state-detail"]'),
    ).toBeNull();
  });

  it("puts the focus on the title when a retry fails again", async () => {
    // A retry that fails swaps a new error state in: the button that had
    // the focus is gone.
    let fail: () => void = () => {};
    function Segment() {
      const [attempt, setAttempt] = useState(0);
      fail = () => setAttempt((n) => n + 1);
      return <DataRouteError key={attempt} reset={() => fail()} />;
    }
    ({ unmount } = await mountI18n(<Segment />));
    const retry = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === t.retry,
    );
    retry?.focus();
    await act(async () => {
      retry?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(retry?.isConnected).toBe(false);
    expect(document.activeElement).toBe(title());
  });

  it("does not take the focus when it first shows", async () => {
    ({ unmount } = await mountI18n(<DataRouteError reset={() => {}} />));
    expect(document.activeElement).toBe(document.body);
  });
});

describe("DataRouteNotFound", () => {
  it("is the not-found state with a way back", () => {
    const html = renderI18n(
      <DataRouteNotFound backHref="/workspaces/w1/sync" />,
    );
    const box = document.createElement("div");
    box.innerHTML = html;
    expect(
      box.querySelector('[data-slot="page-state"]')?.getAttribute("data-kind"),
    ).toBe("not-found");
    expect(box.querySelector("h1")?.textContent).toBe(t.notFoundTitle);
    const back = box.querySelector("a");
    expect(back?.getAttribute("href")).toBe("/workspaces/w1/sync");
    expect(back?.textContent).toBe(t.back);
  });
});

describe("DataRouteNoAccess", () => {
  it("names the member's role and who can change it, with a way back", () => {
    const html = renderI18n(
      <DataRouteNoAccess backHref="/workspaces/w1" role="viewer" />,
      "de",
    );
    const box = document.createElement("div");
    box.innerHTML = html;
    expect(
      box.querySelector('[data-slot="page-state"]')?.getAttribute("data-kind"),
    ).toBe("no-access");
    const de = workspaceDe.workspace.routeStates;
    expect(box.querySelector("h1")?.textContent).toBe(de.noAccessTitle);
    expect(box.textContent).toContain(commonDe.common.roles.viewer);
    expect(box.querySelector("a")?.getAttribute("href")).toBe("/workspaces/w1");
  });
});
