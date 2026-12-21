// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { WEB_CATALOGS } from "@/lib/i18n/catalogs";
import { I18nProvider } from "@/lib/i18n/client";
import { NotifyProvider } from "@/lib/notify/notify-provider";

import { OutsideShellNotices } from "./outside-shell-notices";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

describe("OutsideShellNotices", () => {
  it("renders nothing without a notice", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
          <NotifyProvider>
            <OutsideShellNotices />
          </NotifyProvider>
        </I18nProvider>,
      ),
    );
    // TV mode and the kiosk get no element, not even a wrapper.
    expect(container.innerHTML).toBe("");
  });
});
