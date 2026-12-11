// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConnectionDetail } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { NotifyProvider } from "@/lib/notify/notify-provider";
import { click, settle, typeInto } from "@/test/interact";
import { accessibleDescription, byRole } from "@/test/roles";

import { CustomApiConnectionLogin } from "./connection-login";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

let unmount: (() => Promise<void>) | null = null;
// A browser that masks text fields (jsdom's CSS.supports says no).
beforeEach(() => {
  vi.stubGlobal("CSS", { supports: () => true });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const CONNECTION = {
  id: "c",
  hasCredentials: true,
  setupPending: false,
  state: { authState: "ok" },
  customApi: { loginMissing: false },
} as unknown as ConnectionDetail;

async function mount(
  client: { updateConnection: ReturnType<typeof vi.fn> },
  disabledReason: string | null = null,
) {
  ({ unmount } = await mountI18n(
    <NotifyProvider>
      <CustomApiConnectionLogin
        workspaceId="w"
        connection={CONNECTION}
        method="basic"
        variables={[]}
        client={{ ...client, startCustomOAuth: vi.fn() } as never}
        disabledReason={disabledReason}
      />
    </NotifyProvider>,
  ));
}
const input = (name: string) =>
  document.getElementById(
    `custom-api-connection-secret-${name}`,
  ) as HTMLInputElement | null;

describe("CustomApiConnectionLogin", () => {
  it("shows the method and that a login is stored, never a secret; Replace opens empty fields", async () => {
    await mount({ updateConnection: vi.fn() });
    const card = document.getElementById("custom-api-login")!;
    expect(card.textContent).toContain("Username and password");
    expect(card.textContent).toContain("stored");
    expect(input("password")).toBeNull();
    await click(byRole("button", "Replace the login"));
    expect(input("username")!.value).toBe("");
    // A third party's login that netrics stores: masked, but not a
    // password field, so no manager offers it as netrics' own.
    expect(input("password")!.type).toBe("text");
    expect(input("password")!.className).toContain(
      "[-webkit-text-security:disc]",
    );
    expect(input("password")!.getAttribute("autocomplete")).toBe("off");
    expect(input("username")!.getAttribute("autocomplete")).toBe("off");
    expect(input("username")!.getAttribute("data-1p-ignore")).toBe("true");
    expect(document.activeElement).toBe(input("username"));
  });

  it("a refused login keeps what was typed and says why; leaving asks meanwhile", async () => {
    const updateConnection = vi.fn().mockRejectedValue(new Error("refused"));
    await mount({ updateConnection });
    await click(byRole("button", "Replace the login"));
    await typeInto(input("username")!, "ada");
    await typeInto(input("password")!, "pw");
    await click(byRole("button", "Save login"));
    await settle();
    expect(updateConnection).toHaveBeenCalledTimes(1);
    expect(input("username")!.value).toBe("ada");
    expect(input("password")!.value).toBe("pw");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "Login not saved",
    );
    const leaving = confirmLeave();
    await settle();
    expect(document.querySelector('[data-slot="modal"]')).not.toBeNull();
    await click(
      [...document.querySelectorAll<HTMLButtonElement>("button")].find(
        (b) => b.textContent === "Stay",
      )!,
    );
    expect(await leaving).toBe(false);
  });

  it("a refusal naming a field shows at that field, which takes the focus", async () => {
    const updateConnection = vi
      .fn()
      .mockRejectedValue(new Error("Password is too short"));
    await mount({ updateConnection });
    await click(byRole("button", "Replace the login"));
    await typeInto(input("username")!, "ada");
    await typeInto(input("password")!, "pw");
    await click(byRole("button", "Save login"));
    await settle();
    expect(input("password")!.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(input("password")!)).toContain(
      "Password is too short",
    );
    expect(document.activeElement).toBe(input("password"));
    expect(document.querySelector('[data-slot="banner"]')).toBeNull();
  });

  it("a sign-in that did not start says so, not that the login was not saved", async () => {
    const startCustomOAuth = vi.fn().mockRejectedValue(new Error("down"));
    ({ unmount } = await mountI18n(
      <NotifyProvider>
        <CustomApiConnectionLogin
          workspaceId="w"
          connection={
            {
              ...CONNECTION,
              setupPending: true,
            } as unknown as ConnectionDetail
          }
          method="oauth_authorization_code"
          variables={[]}
          client={{ updateConnection: vi.fn(), startCustomOAuth } as never}
        />
      </NotifyProvider>,
    ));
    await click(byRole("button", "Sign in"));
    await settle();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "Sign-in could not start",
    );
  });

  it("without connections:update: the facts, and Replace disabled with the reason", async () => {
    await mount(
      { updateConnection: vi.fn() },
      "Your role cannot change sources.",
    );
    const replace = byRole("button", "Replace the login");
    expect(replace.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(replace)).toContain(
      "Your role cannot change sources.",
    );
    expect(document.querySelector("form")).toBeNull();
  });
});
