// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectionSignedKeyView } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ApiError, apiErrorMessage } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { workspaceDe } from "@/messages/workspace/de";
import { confirmLeave } from "@/lib/leave-check";
import type { SignedKeyStrategy } from "@/lib/signed-key";
import { click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  byLabel,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { SignedKeyPanel } from "./signed-key-panel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const update = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateConnection: (...args: unknown[]) => update(...args),
}));

// The key of a signed-key connection on its Settings tab (plan Task 17):
// one Card with the key's state as a chip, its non-secret fields as
// facts, and "Replace key" opening a flyout with the key form.

const ISSUER = "57246542-96fe-1a63-e053-0824d011072a";
const OTHER_ISSUER = "69a6de70-03db-47e3-e053-5b8c7c11a4d1";
const PEM = "-----BEGIN PRIVATE KEY-----\nMIGT\n-----END PRIVATE KEY-----";

const STRATEGY: SignedKeyStrategy = {
  strategy: "signed-key",
  provider: "app-store-connect",
  providerName: "App Store Connect",
  setup: {
    steps: ["Open App Store Connect."],
    url: "https://appstoreconnect.apple.com/access/integrations/api",
  },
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

const STORED: ConnectionSignedKeyView = {
  provider: "app-store-connect",
  fields: [
    { key: "issuerId", label: "Issuer ID", value: ISSUER },
    { key: "keyId", label: "Key ID", value: "OLDKEY0001" },
  ],
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  update.mockReset();
  document.body.innerHTML = "";
});

async function mount(
  props: {
    authFailed?: boolean;
    canUpdate?: boolean;
    hasCredentials?: boolean;
    signedKey?: ConnectionSignedKeyView | null;
  } = {},
  locale: Locale = "en",
) {
  ({ unmount } = await mountI18n(
    <SignedKeyPanel
      workspaceId="w"
      connectionId="c"
      strategy={STRATEGY}
      signedKey={props.signedKey === undefined ? STORED : props.signedKey}
      hasCredentials={props.hasCredentials ?? true}
      authFailed={props.authFailed ?? false}
      canUpdate={props.canUpdate ?? true}
    />,
    locale,
  ));
  await settle();
}

const card = () => document.getElementById("replace-key")!;
const chip = () => card().querySelector('[data-slot="status-chip"]');

/** Opens the flyout and fills in a new key (pasted). */
async function fillNewKey(keyId = "NEWKEY0002") {
  await typeInto(byLabel("Key ID"), keyId);
  await click(byRole("button", "Paste the key instead"));
  await typeInto(byLabel("Private key"), PEM);
}

describe("SignedKeyPanel", () => {
  it("is one Card: the key's state as a chip, its non-secret fields as facts, never the private key", async () => {
    await mount();
    expect(card().getAttribute("data-slot")).toBe("card");
    expect(byRole("heading", "App Store Connect key", card()).tagName).toBe(
      "H2",
    );
    expect(card().tagName).toBe("SECTION");
    expect(chip()?.textContent).toBe("Accepted");
    expect(hasText("Stored, encrypted (never shown)", card())).toBe(true);
    expect(hasText(ISSUER, card())).toBe(true);
    expect(hasText("OLDKEY0001", card())).toBe(true);
    // The form is behind the one button, not in the page.
    expect(queryByRole("dialog")).toBeNull();
    expect(byRole("button", "Replace key")).toBeTruthy();
  });

  it("the panel shows the paused state with the upload action when authFailed", async () => {
    await mount({ authFailed: true });
    // The plan's name; the key's own state reads "Refused" wherever it is
    // shown (one word per fact; the analytics card says collection is
    // paused, with this cause beside it).
    expect(chip()?.textContent).toBe("Refused");
    expect(chip()?.getAttribute("data-tone")).toBe("error");
    // One problem banner in the frame: no second alert here.
    expect(card().querySelector('[role="alert"]')).toBeNull();
    const upload = byRole("button", "Upload a new App Store Connect key");
    expect(upload.getAttribute("aria-disabled")).toBeNull();
    // Nothing opens by itself; the action opens the form with its steps.
    expect(queryByRole("dialog")).toBeNull();
    await click(upload);
    const dialog = byRole("dialog", "Upload a new App Store Connect key");
    expect(hasText("Open App Store Connect.", dialog)).toBe(true);
  });

  it("without connections:update the action is disabled with its reason", async () => {
    await mount({ canUpdate: false, authFailed: true });
    const action = byRole("button", "Upload a new App Store Connect key");
    expect(action.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(action)).toContain(
      "Ask a workspace owner, admin or editor to replace the key.",
    );
    await click(action);
    expect(queryByRole("dialog")).toBeNull();
  });

  it("without a stored key: no key yet, and no fields to show", async () => {
    await mount({ hasCredentials: false, signedKey: null });
    expect(chip()?.textContent).toBe("No key yet");
    expect(hasText("None", card())).toBe(true);
  });

  it("replaces the key: the issuer ID is kept, the key ID asked anew; the old key is named for revoking", async () => {
    await mount();
    update.mockResolvedValue({
      connection: {
        signedKey: {
          ...STORED,
          fields: [
            { key: "issuerId", label: "Issuer ID", value: ISSUER },
            { key: "keyId", label: "Key ID", value: "NEWKEY0002" },
          ],
        },
      },
    });
    await click(byRole("button", "Replace key"));
    expect((byLabel("Issuer ID") as HTMLInputElement).value).toBe(ISSUER);
    expect((byLabel("Key ID") as HTMLInputElement).value).toBe("");
    await fillNewKey();
    await click(byRole("button", "Check and replace key"));
    await settle();
    expect(update).toHaveBeenCalledWith("w", "c", {
      credentials: {
        issuerId: ISSUER,
        keyId: "NEWKEY0002",
        privateKey: PEM,
      },
    });
    // Closed: the private key left the page with the form.
    expect(queryByRole("dialog")).toBeNull();
    expect(document.body.innerHTML).not.toContain("MIGT");
    const result = card().querySelector('[role="status"]')!;
    expect(hasText("netrics now uses key NEWKEY0002", result)).toBe(true);
    expect(
      hasText("Now revoke the old key OLDKEY0001 in App Store Connect", result),
    ).toBe(true);
    expect(
      byRole("link", /Open App Store Connect API keys/, result).getAttribute(
        "href",
      ),
    ).toBe(STRATEGY.setup!.url);
  });

  it("after a replace, the form starts from the new key: its issuer, nothing typed, nothing to discard", async () => {
    // A first key (no stored view yet), from a team the page did not know.
    await mount({ hasCredentials: false, signedKey: null });
    update.mockResolvedValue({
      connection: {
        signedKey: {
          ...STORED,
          fields: [
            { key: "issuerId", label: "Issuer ID", value: OTHER_ISSUER },
            { key: "keyId", label: "Key ID", value: "NEWKEY0002" },
          ],
        },
      },
    });
    await click(byRole("button", "Replace key"));
    await typeInto(byLabel("Issuer ID"), OTHER_ISSUER);
    await fillNewKey();
    await click(byRole("button", "Check and replace key"));
    await settle();
    expect(queryByRole("dialog")).toBeNull();

    await click(byRole("button", "Replace key"));
    expect((byLabel("Issuer ID") as HTMLInputElement).value).toBe(OTHER_ISSUER);
    expect((byLabel("Key ID") as HTMLInputElement).value).toBe("");
    // Not dirty: Cancel closes without a question, and leaving asks nothing.
    expect(await confirmLeave()).toBe(true);
    await click(byRole("button", "Cancel"));
    expect(queryByRole("alertdialog")).toBeNull();
    expect(queryByRole("dialog")).toBeNull();
  });

  it("a refused key changes nothing: the input stays, with the reason", async () => {
    await mount();
    const refusal = new ApiError(400, "invalid_credentials");
    update.mockRejectedValue(refusal);
    await click(byRole("button", "Replace key"));
    await fillNewKey();
    await click(byRole("button", "Check and replace key"));
    await settle();
    const dialog = byRole("dialog", "Replace key");
    expect((byLabel("Key ID") as HTMLInputElement).value).toBe("NEWKEY0002");
    const message = apiErrorMessage(refusal, "en");
    const error = dialog.querySelector('[role="alert"]')!;
    expect(hasText("The stored key was not changed.", error)).toBe(true);
    expect(hasText(message, error)).toBe(true);
  });

  it("a typed key is unsaved work: leaving asks, closing asks to discard", async () => {
    await mount();
    await click(byRole("button", "Replace key"));
    await typeInto(byLabel("Key ID"), "NEWKEY0002");
    const leaving = confirmLeave();
    await settle();
    await click(byRole("button", "Stay"));
    expect(await leaving).toBe(false);
    await click(byRole("button", "Cancel"));
    await click(byRole("button", "Keep editing"));
    expect((byLabel("Key ID") as HTMLInputElement).value).toBe("NEWKEY0002");
    await click(byRole("button", "Cancel"));
    await click(byRole("button", "Discard"));
    await settle();
    expect(queryByRole("dialog")).toBeNull();
    expect(await confirmLeave()).toBe(true);
  });

  it("is German throughout", async () => {
    await mount({ authFailed: true }, "de");
    const de = workspaceDe.connections;
    expect(
      byRole(
        "heading",
        de.keyPanel.title.replace("{name}", "App Store Connect"),
        card(),
      ),
    ).toBeTruthy();
    expect(chip()?.textContent).toBe(de.detail.signInStates.auth_failed);
    expect(hasText(de.keyPanel.stored, card())).toBe(true);
    const upload = byRole(
      "button",
      de.keyPanel.uploadNew.replace("{name}", "App Store Connect"),
    );
    await click(upload);
    expect(
      byRole("button", de.keyPanel.checkAndReplace, byRole("dialog")),
    ).toBeTruthy();
    expect(card().textContent).not.toMatch(/Replace|Upload|Refused/);
  });
});
