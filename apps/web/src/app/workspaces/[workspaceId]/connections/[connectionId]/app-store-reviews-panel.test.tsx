// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppStoreReviewsStatusResponse } from "@netrics/contracts";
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

import { AppStoreReviewsPanel } from "./app-store-reviews-panel";

const status = vi.fn();
const update = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getAppStoreReviews: (...args: unknown[]) => status(...args),
  updateConnection: (...args: unknown[]) => update(...args),
}));

// "App Store ratings and reviews" on a store connection's Settings tab
// (plan Task 17): the optional Customer Support key's state as a chip and
// a fact, adding or replacing it in a flyout, removing it after a
// question.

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

const reviews = (
  value: Partial<AppStoreReviewsStatusResponse> = {},
): AppStoreReviewsStatusResponse => ({
  status: "not_configured",
  keyId: null,
  message: null,
  keysUrl: KEYS_URL,
  ...value,
});

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  status.mockReset();
  update.mockReset();
  document.body.innerHTML = "";
});

async function mount(canUpdate = true, locale: Locale = "en") {
  ({ unmount } = await mountI18n(
    <AppStoreReviewsPanel
      workspaceId="w"
      connectionId="c"
      strategy={STRATEGY}
      canUpdate={canUpdate}
    />,
    locale,
  ));
  await settle();
}

const card = () => document.getElementById("app-store-reviews")!;
const chip = () => card().querySelector('[data-slot="status-chip"]');

describe("AppStoreReviewsPanel", () => {
  it("is one Card: no key yet as a chip, and Add opening the key form", async () => {
    status.mockResolvedValue(reviews());
    await mount();
    expect(
      byRole("heading", "App Store ratings and reviews", card()).tagName,
    ).toBe("H2");
    expect(card().tagName).toBe("SECTION");
    expect(chip()?.textContent).toBe("Not set up");
    expect(hasText("Reviews: add a Customer Support key.", card())).toBe(true);
    expect(queryByRole("button", "Remove reviews key")).toBeNull();
    expect(queryByRole("dialog")).toBeNull();
    await click(byRole("button", "Add a Customer Support key (optional)"));
    expect(
      byRole("dialog", "Add a Customer Support key (optional)"),
    ).toBeTruthy();
    // The issuer ID is the team's: not asked again.
    expect(() => byLabel("Issuer ID")).toThrow();
  });

  it("stores a key after Apple's check, and reads the status again", async () => {
    status.mockResolvedValue(reviews());
    update.mockResolvedValue({ connection: {} });
    await mount();
    await click(byRole("button", "Add a Customer Support key (optional)"));
    await typeInto(byLabel("Key ID"), "CS5UPP0RT1");
    await click(byRole("button", "Paste the key instead"));
    await typeInto(byLabel("Private key"), PEM);
    status.mockResolvedValue(
      reviews({ status: "active", keyId: "CS5UPP0RT1" }),
    );
    await click(byRole("button", "Check and store the key"));
    await settle();
    expect(update).toHaveBeenCalledWith("w", "c", {
      credentials: { reviews: { keyId: "CS5UPP0RT1", privateKey: PEM } },
    });
    expect(queryByRole("dialog")).toBeNull();
    expect(document.body.innerHTML).not.toContain("MIGT");
    expect(chip()?.textContent).toBe("Active");
    const result = card().querySelector('[role="status"]')!;
    expect(hasText("Customer Support key CS5UPP0RT1 stored.", result)).toBe(
      true,
    );
  });

  it("removes the key after a question, and names it for revoking", async () => {
    status.mockResolvedValue(
      reviews({ status: "active", keyId: "CS5UPP0RT1" }),
    );
    update.mockResolvedValue({ connection: {} });
    await mount();
    expect(
      hasText("Reading ratings and reviews (key CS5UPP0RT1).", card()),
    ).toBe(true);
    await click(byRole("button", "Remove reviews key"));
    const question = byRole("alertdialog");
    // The title asks; the text says what happens, without asking again.
    expect(hasText("Remove the reviews key?", question)).toBe(true);
    expect(
      hasText(
        "netrics deletes its copy of the Customer Support key CS5UPP0RT1.",
        question,
      ),
    ).toBe(true);
    expect((question.textContent ?? "").match(/\?/g)).toHaveLength(1);
    status.mockResolvedValue(reviews());
    await click(byRole("button", "Remove reviews key", question));
    await settle();
    expect(update).toHaveBeenCalledWith("w", "c", {
      credentials: { reviews: null },
    });
    const result = card().querySelector('[role="status"]')!;
    expect(hasText("Reviews key removed.", result)).toBe(true);
    expect(hasText("Revoke key CS5UPP0RT1 in App Store Connect", result)).toBe(
      true,
    );
    expect(
      byRole("link", /Open App Store Connect API keys/, result),
    ).toBeTruthy();
  });

  it("a paused key shows as the chip and Apple's reason, not as an alert", async () => {
    status.mockResolvedValue(
      reviews({
        status: "paused",
        keyId: "CS5UPP0RT1",
        message: "Apple refused the key.",
      }),
    );
    await mount();
    expect(chip()?.textContent).toBe("Paused");
    expect(card().querySelector('[role="alert"]')).toBeNull();
    expect(hasText("Apple refused the key.", card())).toBe(true);
    expect(hasText("Sales and analytics keep syncing.", card())).toBe(true);
    expect(byRole("button", "Upload a new reviews key")).toBeTruthy();
  });

  it("without connections:update the action is disabled with its reason", async () => {
    await mount(false);
    expect(status).not.toHaveBeenCalled();
    const action = byRole("button", "Add a Customer Support key (optional)");
    expect(action.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(action)).toContain(
      "Ask a workspace owner, admin or editor to add a Customer Support key.",
    );
  });

  it("reads the status again when the analytics card stored the key (#715)", async () => {
    status.mockResolvedValue(reviews());
    await mount();
    status.mockResolvedValue(
      reviews({ status: "active", keyId: "CS5UPP0RT1" }),
    );
    await act(async () => {
      window.dispatchEvent(new Event(REVIEWS_KEY_CHANGED_EVENT));
    });
    await settle();
    expect(chip()?.textContent).toBe("Active");
  });

  it("is German throughout", async () => {
    status.mockResolvedValue(reviews({ status: "active", keyId: "K" }));
    await mount(true, "de");
    const de = workspaceDe.connections.appStoreReviews;
    expect(byRole("heading", de.title, card())).toBeTruthy();
    expect(chip()?.textContent).toBe(de.chip.active);
    expect(hasText(de.lead.active, card())).toBe(true);
    expect(byRole("button", de.remove)).toBeTruthy();
    expect(byRole("button", de.replace)).toBeTruthy();
    expect(card().textContent).not.toMatch(/Remove|Replace|Active/);
  });
});
