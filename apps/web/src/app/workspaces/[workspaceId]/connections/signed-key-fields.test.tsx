// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConnectorAuthStrategy } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { signedKeyStrategyOf, type SignedKeyStrategy } from "@/lib/signed-key";
import { workspaceEn } from "@/messages/workspace/en";
import { click } from "@/test/interact";
import { byRole } from "@/test/roles";

import { SignedKeyFields } from "./signed-key-fields";

const t = workspaceEn.connections.signedKey;

let unmount: (() => Promise<void>) | null = null;
// A browser that masks text (jsdom's CSS.supports says no).
beforeEach(() => {
  vi.stubGlobal("CSS", { supports: () => true });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

function strategy(
  provider: string,
  extra: Partial<ConnectorAuthStrategy> = {},
): SignedKeyStrategy {
  return signedKeyStrategyOf({
    authStrategies: [
      {
        strategy: "signed-key",
        provider,
        providerName: "Example",
        fields: [
          {
            key: "keyId",
            label: "Key ID",
            description: "Above the list of keys.",
            input: "text",
            secret: false,
            maxBytes: 64,
          },
          {
            key: "privateKey",
            label: "Private key",
            description: "The key file.",
            input: "file",
            secret: true,
            maxBytes: 4096,
          },
        ],
        ...extra,
      },
    ],
  })!;
}

/** The private key's paste box: a SecretTextarea, masked, write-only. */
function expectSecretTextarea() {
  const box = document.querySelector<HTMLTextAreaElement>(
    '[data-slot="secret-textarea"] textarea',
  );
  expect(box, "a SecretTextarea").not.toBeNull();
  expect(box!.value).toBe("");
  expect(box!.className).toContain("[-webkit-text-security:disc]");
  expect(box!.getAttribute("autocomplete")).toBe("off");
  expect(box!.getAttribute("spellcheck")).toBe("false");
  expect(box!.getAttribute("autocorrect")).toBe("off");
  expect(box!.getAttribute("data-1p-ignore")).toBe("true");
  // Named by its Field; its show/hide toggle says whose value it shows.
  expect(byRole("textbox", "Private key")).toBe(box);
  expect(
    byRole("button", "Show Private key").getAttribute("aria-pressed"),
  ).toBe("false");
  // No other textarea holds the private key.
  expect(document.querySelectorAll("textarea")).toHaveLength(1);
}

describe("SignedKeyFields", () => {
  it("both private key fields of the signed key form are SecretTextareas", async () => {
    // A provider whose key is a file, pasted instead.
    ({ unmount } = await mountI18n(
      <SignedKeyFields
        strategy={strategy("example")}
        values={{}}
        onChange={() => {}}
      />,
    ));
    expect(document.querySelector("textarea")).toBeNull();
    await click(byRole("button", t.pasteInstead));
    expectSecretTextarea();
    await unmount!();
    unmount = null;
    document.body.innerHTML = "";

    // A provider that generates a key pair (ADR 0020): "I already have a
    // private key", then pasted.
    ({ unmount } = await mountI18n(
      <SignedKeyFields
        strategy={strategy("example-generated", { generatedKeyPair: true })}
        values={{}}
        onChange={() => {}}
        keyPair={{ workspaceId: "w", value: null, onChange: () => {} }}
      />,
    ));
    await click(byRole("button", t.keyPair.haveKey));
    await click(byRole("button", t.pasteInstead));
    expectSecretTextarea();
  });
});
