// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { RequestTimeProvider } from "@/lib/request-time";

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

  it("renders the absolute time in the initial zone (UTC) on the server, never blank", () => {
    // The server's clock and zone are not the browser's: the server and
    // the browser's first render show the absolute time in the zone the
    // page starts with, named; the relative words follow once hydrated.
    const html = renderI18n(<RelativeTime value={TWO_HOURS_AGO} locale="en" />);
    expect(html).toContain(`dateTime="${TWO_HOURS_AGO}"`);
    expect(html).toMatch(/Dec 10, 2026, 10:00\s?AM UTC/);
    expect(html).not.toContain("ago");
    const de = renderI18n(
      <RelativeTime value={TWO_HOURS_AGO} locale="de" />,
      "de",
    );
    expect(de).toMatch(/10\.12\.2026, 10:00 UTC/);
  });

  it("hydrates the server markup without a mismatch, then says how long ago", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const html = renderI18n(<RelativeTime value={TWO_HOURS_AGO} locale="en" />);
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const errors: unknown[] = [];
    const { hydrateRoot } = await import("react-dom/client");
    const { I18nProvider } = await import("@/lib/i18n/client");
    const { WEB_CATALOGS } = await import("@/lib/i18n/catalogs");
    const { ViewerTimeZoneProvider } = await import("@/lib/viewer-time-zone");
    let root: ReturnType<typeof hydrateRoot> | null = null;
    await act(async () => {
      root = hydrateRoot(
        container,
        <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
          <ViewerTimeZoneProvider zone="UTC">
            <RelativeTime value={TWO_HOURS_AGO} locale="en" />
          </ViewerTimeZoneProvider>
        </I18nProvider>,
        { onRecoverableError: (error) => errors.push(error) },
      );
    });
    expect(errors).toEqual([]);
    expect(container.querySelector("time")?.textContent).toBe("2 hours ago");
    await act(async () => root?.unmount());
  });

  it("says the words on the server for the request time, the same the browser will (#1140)", () => {
    // The page's first render is not a date that hydration turns into
    // words: a table sized to its content would jump.
    const html = renderI18n(
      <RequestTimeProvider now={NOW}>
        <RelativeTime value={TWO_HOURS_AGO} locale="en" />
      </RequestTimeProvider>,
    );
    expect(html).toMatch(/>2 hours ago<\/time>/);
    expect(html).toContain('data-clock="server"');
    // The absolute time, in the zone the page starts with, named.
    expect(html).toMatch(/title="Dec 10, 2026, 10:00\s?AM UTC"/);
    const de = renderI18n(
      <RequestTimeProvider now={NOW}>
        <RelativeTime value={TWO_HOURS_AGO} locale="de" />
      </RequestTimeProvider>,
      "de",
    );
    expect(de).toMatch(/>vor 2 Stunden<\/time>/);
    // A day ago and in the future, too: no time zone in the words.
    const yesterday = renderI18n(
      <RequestTimeProvider now={NOW}>
        <RelativeTime value="2026-12-09T11:00:00.000Z" locale="en" />
        <RelativeTime value="2026-12-10T12:30:00.000Z" locale="de" />
      </RequestTimeProvider>,
    );
    expect(yesterday).toMatch(/>yesterday<\/time>/);
    expect(yesterday).toMatch(/>in 30 Minuten<\/time>/);
  });

  it("hydrates the server's words without a mismatch or a change, then follows the browser's clock", async () => {
    const html = renderI18n(
      <RequestTimeProvider now={NOW}>
        <RelativeTime value={TWO_HOURS_AGO} locale="de" />
      </RequestTimeProvider>,
      "de",
    );
    // The browser hydrates seconds after the server rendered.
    vi.useFakeTimers({ now: NOW + 3_000, toFake: ["Date"] });
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const before = container.querySelector("time")?.textContent;
    expect(before).toBe("vor 2 Stunden");
    const errors: unknown[] = [];
    const { hydrateRoot } = await import("react-dom/client");
    const { I18nProvider } = await import("@/lib/i18n/client");
    const { WEB_CATALOGS } = await import("@/lib/i18n/catalogs");
    const { ViewerTimeZoneProvider } = await import("@/lib/viewer-time-zone");
    let root: ReturnType<typeof hydrateRoot> | null = null;
    await act(async () => {
      root = hydrateRoot(
        container,
        <I18nProvider locale="de" messages={WEB_CATALOGS.de}>
          <ViewerTimeZoneProvider zone="UTC">
            <RequestTimeProvider now={NOW}>
              <RelativeTime value={TWO_HOURS_AGO} locale="de" />
            </RequestTimeProvider>
          </ViewerTimeZoneProvider>
        </I18nProvider>,
        { onRecoverableError: (error) => errors.push(error) },
      );
    });
    expect(errors).toEqual([]);
    const time = container.querySelector("time");
    expect(time?.textContent).toBe(before);
    expect(time?.getAttribute("data-clock")).toBe("browser");
    await act(async () => root?.unmount());
  });
});
