// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type { FailingSource } from "@/lib/app-nav";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";

import { Bell } from "./bell";

const W = "w1";
const failing: FailingSource[] = [
  { id: "c1", name: "Railway apps", health: "auth_failed" },
  { id: "c2", name: "Search Console", health: "setup" },
];

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function open(list: FailingSource[], locale: "en" | "de" = "en") {
  ({ unmount } = await mountI18n(
    <Bell failing={list} workspaceId={W} />,
    locale,
  ));
  await act(async () =>
    document.querySelector<HTMLElement>('[data-testid="bell"]')!.click(),
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  return document.querySelector<HTMLElement>('[data-testid="bell-popover"]')!;
}

describe("Bell", () => {
  it("has a dot, and says how many, only while sources need attention", () => {
    const some = renderI18n(<Bell failing={failing} workspaceId={W} />);
    expect(some).toContain('data-testid="bell-dot"');
    expect(some).toContain(
      'aria-label="Source health: 2 sources need attention"',
    );
    const none = renderI18n(<Bell failing={[]} workspaceId={W} />);
    expect(none).not.toContain("bell-dot");
    expect(none).toContain('aria-label="Source health"');
    expect(
      renderI18n(<Bell failing={failing} workspaceId={W} />, "de"),
    ).toContain(
      'aria-label="Zustand der Quellen: 2 Quellen brauchen Aufmerksamkeit"',
    );
  });

  it("lists the sources with their state, linking to their pages", async () => {
    const popover = await open(failing);
    expect(popover.getAttribute("aria-label")).toBe(
      "Sources needing attention",
    );
    const links = Array.from(popover.querySelectorAll("a")).map((link) => [
      link.getAttribute("href"),
      link.textContent,
    ]);
    expect(links).toEqual([
      ["/workspaces/w1/connections/c1", "Railway appsAuth failed"],
      [
        "/workspaces/w1/connections/c2?tab=settings#finish-setup",
        "Search ConsoleSetup unfinished",
      ],
      ["/workspaces/w1/sync", "Open sync health"],
    ]);
    const tones = Array.from(
      popover.querySelectorAll('[data-slot="status-chip"]'),
    ).map((chip) => chip.getAttribute("data-tone"));
    expect(tones).toEqual(["error", "warning"]);
  });

  it("says when nothing needs attention", async () => {
    const popover = await open([], "de");
    expect(popover.textContent).toContain(
      "Keine Quelle braucht Aufmerksamkeit.",
    );
    expect(popover.querySelectorAll("a")).toHaveLength(1);
  });
});
