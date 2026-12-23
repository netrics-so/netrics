// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeployWatcherOptions } from "@/lib/deploy-skew";
import { webTranslator, WEB_CATALOGS } from "@/lib/i18n/catalogs";
import { I18nProvider } from "@/lib/i18n/client";
import {
  NotifyProvider,
  useNoticeView,
  type NoticeView,
} from "@/lib/notify/notify-provider";

import { DeployWatcher } from "./deploy-watcher";

/*
 * The watcher with a fake lib/deploy-skew watcher: what it decides is
 * deploy-skew's (its own tests); here only how the watcher says it.
 */
const fake = vi.hoisted(() => ({
  options: null as DeployWatcherOptions | null,
}));
vi.mock("@/lib/deploy-skew", async (original) => ({
  ...(await original<typeof import("@/lib/deploy-skew")>()),
  // The bundle's commit is "" in a test build: say it is a real one.
  isRealCommit: () => true,
  createDeployWatcher: (options: DeployWatcherOptions) => {
    fake.options = options;
    return {
      check: async () => ({ action: "none" }),
      maybeCheck: async () => null,
      settled: false,
    };
  },
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const t = webTranslator("en", "shell");

let view: NoticeView;
function Probe() {
  view = useNoticeView();
  return null;
}

let root: Root | null = null;
async function mount() {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
        <NotifyProvider>
          <DeployWatcher />
          <Probe />
        </NotifyProvider>
      </I18nProvider>,
    ),
  );
  expect(fake.options).not.toBeNull();
  return fake.options!;
}

const realLocation = window.location;
let reload = vi.fn();
/** jsdom cannot reload: a location with the path and a reload to count. */
function stubLocation(pathname: string) {
  reload = vi.fn();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...realLocation, pathname, reload },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  fake.options = null;
  stubLocation("/workspaces/w1");
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.useRealTimers();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: realLocation,
  });
});

describe("DeployWatcher", () => {
  it('"reloading" pushes the progress notice, "on-navigation" the sticky one', async () => {
    const options = await mount();
    expect(view.current).toBeNull();

    await act(async () => options.reloadWithNotice());
    expect(view.current?.notice).toEqual({
      kind: "progress",
      title: t("deployNotice.reloading"),
    });
    expect(reload).not.toHaveBeenCalled();

    await act(async () => options.deferToNavigation());
    // The reloading notice gave way; the waiting one follows it.
    await act(async () => vi.advanceTimersByTime(1000));
    const waiting = view.current?.notice;
    expect(waiting?.kind).toBe("info");
    expect(waiting?.sticky).toBe(true);
    expect(waiting?.title).toBe(t("deployNotice.waiting"));
    expect(waiting?.action?.label).toBe(t("deployNotice.reloadNow"));
    // Sticky: still there long after a notice's time.
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(view.current?.notice.title).toBe(t("deployNotice.waiting"));
  });

  it.each(["/kiosk", "/workspaces/w1/dashboards/d1/tv"])(
    "on a wall screen (%s) nothing is pushed",
    async (path) => {
      stubLocation(path);
      const options = await mount();
      await act(async () => options.deferToNavigation());
      expect(view.current).toBeNull();
      // reloadWithNotice is deploy-skew's choice for the app, never a
      // wall's; were it called there, it reloads without a word.
      await act(async () => options.reloadWithNotice());
      expect(reload).toHaveBeenCalledOnce();
      expect(view.current).toBeNull();
    },
  );
});

describe("deploy notice", () => {
  it("is worded in both languages", () => {
    expect(webTranslator("en", "shell")("deployNotice.reloading")).toBe(
      "A new version of netrics is ready. Reloading …",
    );
    expect(webTranslator("de", "shell")("deployNotice.waiting")).toBe(
      "Eine neue Version ist da. Sie lädt mit deiner nächsten Seite.",
    );
  });
});
