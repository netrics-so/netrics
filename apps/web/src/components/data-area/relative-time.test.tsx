// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";

import { RelativeTime } from "./relative-time";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const TWO_HOURS_AGO = "2026-12-10T10:00:00.000Z";

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.useRealTimers();
  document.body.innerHTML = "";
});

async function mount(ui: React.ReactNode, locale: "en" | "de" = "en") {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  ({ unmount } = await mountI18n(ui, locale));
  return document.querySelector("time");
}

describe("RelativeTime", () => {
  it("says how long ago, with the absolute time as its title", async () => {
    const time = await mount(
      <RelativeTime value={TWO_HOURS_AGO} locale="en" />,
    );
    expect(time?.textContent).toBe("2 hours ago");
    expect(time?.getAttribute("dateTime")).toBe(TWO_HOURS_AGO);
    const title = time?.getAttribute("title") ?? "";
    // The absolute time in the viewer's zone, with the date and the year.
    expect(title).toMatch(/2026/);
    expect(title).toMatch(/Dec/);
    expect(title).not.toBe(time?.textContent);
  });

  it("speaks the page's language", async () => {
    const time = await mount(
      <RelativeTime value={TWO_HOURS_AGO} locale="de" />,
      "de",
    );
    expect(time?.textContent).toBe("vor 2 Stunden");
    expect(time?.getAttribute("title")).toMatch(/10\.12\.2026/);
  });

  it("shows a dash, or the given text, without a time", async () => {
    await mount(<RelativeTime value={null} locale="en" />);
    expect(document.body.textContent).toBe("—");
    expect(document.querySelector("time")).toBeNull();
    await unmount?.();
    unmount = null;
    await mount(<RelativeTime value={null} locale="en" empty="Never" />);
    expect(document.body.textContent).toBe("Never");
  });

  it("renders the same markup on the server and before hydration, with no clock in it", () => {
    // The server's clock and zone are not the browser's: the text and
    // title follow once hydrated, so hydration never mismatches.
    const html = renderI18n(<RelativeTime value={TWO_HOURS_AGO} locale="en" />);
    expect(html).toContain(`dateTime="${TWO_HOURS_AGO}"`);
    expect(html).not.toContain("ago");
    expect(html).not.toContain("title=");
  });
});
