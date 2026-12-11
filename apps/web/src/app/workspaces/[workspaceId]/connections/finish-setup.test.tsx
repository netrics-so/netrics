// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectionDetail } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";

import { FinishSetup } from "./finish-setup";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

/** A pending OAuth setup whose grant needs reconnecting. */
const CONNECTION = {
  id: "c",
  name: "Search",
  connectorId: "unknown-connector",
  connectorName: "Unknown",
  config: {},
  projectId: null,
  hasCredentials: true,
  setupPending: true,
  customApi: null,
  signedKey: null,
  oauth: { provider: "google", accountEmail: "a@example.com" },
  state: { authState: "needs_reauthorization", authReason: null },
} as unknown as ConnectionDetail;

const reconnects = () =>
  [...document.querySelectorAll("button")].filter((button) =>
    /Reconnect Google/.test(button.textContent ?? ""),
  );

describe("FinishSetup", () => {
  it("offers the reconnect before the form on the connection's page", async () => {
    ({ unmount } = await mountI18n(
      <FinishSetup
        workspaceId="w"
        connection={CONNECTION}
        connector={undefined}
        canUpdate
        returnPath="/r"
      />,
    ));
    expect(reconnects()).toHaveLength(1);
    // No alert of its own: the page's banner says what is wrong.
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it("leaves the reconnect to the banner above it where one is shown (the new connection page)", async () => {
    ({ unmount } = await mountI18n(
      <FinishSetup
        workspaceId="w"
        connection={CONNECTION}
        connector={undefined}
        canUpdate
        returnPath="/r"
        reconnect={false}
      />,
    ));
    expect(reconnects()).toHaveLength(0);
  });
});
