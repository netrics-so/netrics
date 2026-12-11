// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppStoreAnalyticsStatusResponse } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { workspaceDe } from "@/messages/workspace/de";
import { REVIEWS_KEY_CHANGED_EVENT } from "@/lib/app-store-reviews";
import type { SignedKeyStrategy } from "@/lib/signed-key";
import { click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  byLabel,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { AppStoreAnalyticsPanel } from "./app-store-analytics-panel";

const status = vi.fn();
const enable = vi.fn();
const update = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getAppStoreAnalytics: (...args: unknown[]) => status(...args),
  enableAppStoreAnalytics: (...args: unknown[]) => enable(...args),
  updateConnection: (...args: unknown[]) => update(...args),
}));

// "App Store analytics" on a store connection's Settings tab (plan Task
// 17): the apps' analytics state as a chip and facts, and the one-time
// step with a temporary Admin key in a flyout, including the offer of a
// Customer Support key as the reviews key (#715).

const ISSUER = "57246542-96fe-1a63-e053-0824d011072a";
const PEM = "-----BEGIN PRIVATE KEY-----\nMIGT\n-----END PRIVATE KEY-----";
const KEYS_URL = "https://appstoreconnect.apple.com/access/integrations/api";

const STRATEGY = {
  strategy: "signed-key",
  provider: "app-store-connect",
  providerName: "App Store Connect",
  fields: [
    {
      key: "issuerId",
      label: "Issuer ID",
      description: "Issuer",
      input: "text",
      secret: false,
      maxBytes: 64,
    },
    {
      key: "keyId",
      label: "Key ID",
      description: "Key",
      input: "text",
      secret: false,
      maxBytes: 32,
    },
    {
      key: "privateKey",
      label: "Private key",
      description: "File",
      input: "file",
      secret: true,
      maxBytes: 4096,
    },
  ],
} as SignedKeyStrategy;

function apps(
  ...list: Partial<AppStoreAnalyticsStatusResponse["apps"][number]>[]
): AppStoreAnalyticsStatusResponse {
  return {
    apps: list.map((app, index) => ({
      appId: `100${index + 1}`,
      name: `App ${index + 1}`,
      status: "not_enabled",
      latestDay: null,
      message: null,
      ...app,
    })),
    keysUrl: KEYS_URL,
  };
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  status.mockReset();
  enable.mockReset();
  update.mockReset();
  document.body.innerHTML = "";
});

async function mount(
  props: { canUpdate?: boolean; authFailed?: boolean } = {},
  locale: Locale = "en",
) {
  ({ unmount } = await mountI18n(
    <AppStoreAnalyticsPanel
      workspaceId="w"
      connectionId="c"
      strategy={STRATEGY}
      issuerId={ISSUER}
      canUpdate={props.canUpdate ?? true}
      authFailed={props.authFailed ?? false}
    />,
    locale,
  ));
  await settle();
}

const card = () => document.getElementById("app-store-analytics")!;
const chip = () => card().querySelector('[data-slot="status-chip"]');

async function fillAdminKey(keyId = "ADM1NKEY01") {
  await typeInto(byLabel("Key ID"), keyId);
  await click(byRole("button", "Paste the key instead"));
  await typeInto(byLabel("Private key"), PEM);
}

describe("AppStoreAnalyticsPanel", () => {
  it("is one Card: the apps' state as a chip, each app as a fact", async () => {
    status.mockResolvedValue(
      apps({ name: "Focus" }, { name: "Timer", status: "available" }),
    );
    await mount();
    expect(byRole("heading", "App Store analytics", card()).tagName).toBe("H2");
    expect(card().tagName).toBe("SECTION");
    expect(chip()?.textContent).toBe("Not enabled");
    expect(
      hasText(
        "Analytics: request them once with a temporary Admin key.",
        card(),
      ),
    ).toBe(true);
    const facts = card().querySelector('[data-slot="key-value-list"]')!;
    expect(hasText("Focus", facts)).toBe(true);
    expect(hasText("Not enabled", facts)).toBe(true);
    expect(hasText("Timer", facts)).toBe(true);
    expect(hasText("App ID 1001", facts)).toBe(true);
    expect(queryByRole("dialog")).toBeNull();
    expect(byRole("button", "Enable App Store analytics")).toBeTruthy();
  });

  it("a paused request shows as the chip and its reason, not as a second alert", async () => {
    status.mockResolvedValue(apps({ name: "Focus", status: "stopped" }));
    await mount();
    expect(chip()?.textContent).toBe("Paused");
    expect(chip()?.getAttribute("data-tone")).toBe("warning");
    expect(card().querySelector('[role="alert"]')).toBeNull();
    expect(hasText("Apple stopped the report request of Focus", card())).toBe(
      true,
    );
    expect(byRole("button", "Enable App Store analytics")).toBeTruthy();
  });

  it("with a refused Sales key nothing is read; the action says why it waits", async () => {
    await mount({ authFailed: true });
    expect(status).not.toHaveBeenCalled();
    // Paused, with its cause right there in the key's own word, and the
    // way to the key card (one word per fact: the key is "Refused").
    expect(chip()?.textContent).toBe("Paused");
    expect(card().querySelector('[role="alert"]')).toBeNull();
    const facts = card().querySelector('[data-slot="key-value-list"]')!;
    expect(hasText("Sales key", facts)).toBe(true);
    expect(hasText("Refused", facts)).toBe(true);
    expect(byRole("link", "Go to the key", facts).getAttribute("href")).toBe(
      "#replace-key",
    );
    const action = byRole("button", "Enable App Store analytics");
    expect(action.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(action)).toContain(
      "Upload a new App Store Connect key first",
    );
  });

  it("without connections:update the action is disabled with its reason", async () => {
    await mount({ canUpdate: false });
    expect(status).not.toHaveBeenCalled();
    const action = byRole("button", "Enable App Store analytics");
    expect(action.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(action)).toContain(
      "Ask a workspace owner, admin or editor to enable App Store analytics.",
    );
  });

  it("a status that cannot be read says so, with Check again", async () => {
    status.mockRejectedValueOnce(new Error("offline"));
    await mount();
    expect(hasText("The status could not be read", card())).toBe(true);
    status.mockResolvedValue(apps({ status: "available" }));
    await click(byRole("button", "Check again"));
    await settle();
    expect(chip()?.textContent).toBe("Available");
  });

  it("requests analytics with a temporary Admin key, then says to revoke it", async () => {
    status.mockResolvedValue(apps({ name: "Focus" }));
    enable.mockResolvedValue({
      apps: [
        { appId: "1001", name: "Focus", outcome: "created", message: null },
      ],
      keysUrl: KEYS_URL,
    });
    await mount();
    await click(byRole("button", "Enable App Store analytics"));
    const dialog = byRole("dialog", "Enable App Store analytics");
    expect(
      hasText("This form is only for a temporary Admin key.", dialog),
    ).toBe(true);
    expect((byLabel("Issuer ID") as HTMLInputElement).value).toBe(ISSUER);
    await fillAdminKey();
    status.mockResolvedValue(apps({ name: "Focus", status: "requested" }));
    await click(byRole("button", "Request analytics reports"));
    await settle();
    expect(enable).toHaveBeenCalledWith("w", "c", {
      credentials: { issuerId: ISSUER, keyId: "ADM1NKEY01", privateKey: PEM },
    });
    expect(queryByRole("dialog")).toBeNull();
    expect(document.body.innerHTML).not.toContain("MIGT");
    const result = card().querySelector('[role="status"]')!;
    expect(hasText("App Store analytics requested.", result)).toBe(true);
    expect(hasText("Focus: Requested now", result)).toBe(true);
    expect(
      hasText("Now revoke the temporary Admin key ADM1NKEY01", result),
    ).toBe(true);
    expect(chip()?.textContent).toBe("Requested");
  });

  it("cannot be closed while the request runs, so a late answer never lands on an empty form", async () => {
    status.mockResolvedValue(apps({ name: "Focus" }));
    let answer: (value: unknown) => void = () => {};
    enable.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await mount();
    await click(byRole("button", "Enable App Store analytics"));
    await fillAdminKey("CS5UPP0RT1");
    await click(byRole("button", "Request analytics reports"));
    const dialog = byRole("dialog", "Enable App Store analytics");
    // The close button neither closes nor asks while the key is checked.
    await click(byRole("button", "Close", dialog));
    expect(queryByRole("alertdialog")).toBeNull();
    expect(byRole("dialog", "Enable App Store analytics")).toBe(dialog);
    await act(async () =>
      answer({
        apps: [],
        keysUrl: KEYS_URL,
        reviewsKeyOffer: { keyId: "CS5UPP0RT1", replacesKeyId: null },
      }),
    );
    await settle();
    // The offer stands next to the key it is about.
    expect((byLabel("Key ID") as HTMLInputElement).value).toBe("CS5UPP0RT1");
    expect(
      document.querySelector('[data-testid="reviews-key-offer"]'),
    ).not.toBeNull();
  });

  it("offers a Customer Support key as the reviews key, and stores it on confirm (#715)", async () => {
    status.mockResolvedValue(apps({ name: "Focus" }));
    enable.mockResolvedValue({
      apps: [],
      keysUrl: KEYS_URL,
      reviewsKeyOffer: { keyId: "CS5UPP0RT1", replacesKeyId: null },
    });
    update.mockResolvedValue({ connection: {} });
    const changed = vi.fn();
    window.addEventListener(REVIEWS_KEY_CHANGED_EVENT, changed);
    await mount();
    await click(byRole("button", "Enable App Store analytics"));
    await fillAdminKey("CS5UPP0RT1");
    await click(byRole("button", "Request analytics reports"));
    await settle();
    const offer = document.querySelector('[data-testid="reviews-key-offer"]')!;
    expect(hasText("use it as the reviews key?", offer)).toBe(true);
    expect(queryByRole("button", "Replace")).toBeNull();
    await click(byRole("button", "Use for ratings and reviews"));
    await settle();
    expect(update).toHaveBeenCalledWith("w", "c", {
      credentials: { reviews: { keyId: "CS5UPP0RT1", privateKey: PEM } },
    });
    expect(changed).toHaveBeenCalledTimes(1);
    window.removeEventListener(REVIEWS_KEY_CHANGED_EVENT, changed);
    expect(queryByRole("dialog")).toBeNull();
    expect(hasText("Key CS5UPP0RT1 stored as the reviews key.", card())).toBe(
      true,
    );
  });

  it("is German throughout", async () => {
    status.mockResolvedValue(apps({ name: "Focus" }));
    await mount({}, "de");
    const de = workspaceDe.connections.appStoreAnalytics;
    expect(byRole("heading", de.title, card())).toBeTruthy();
    expect(chip()?.textContent).toBe(de.chip.not_enabled);
    expect(hasText(de.lead.enable, card())).toBe(true);
    expect(hasText(de.appId.replace("{id}", "1001"), card())).toBe(true);
    expect(byRole("button", de.enable)).toBeTruthy();
    expect(byRole("button", de.checkAgain)).toBeTruthy();
    expect(card().textContent).not.toMatch(/Enable|Not enabled|App ID/);
  });
});
