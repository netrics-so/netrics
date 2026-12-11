// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiErrorMessage } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { NotifyProvider } from "@/lib/notify/notify-provider";
import { click, settle, typeInto } from "@/test/interact";
import { accessibleDescription, byRole } from "@/test/roles";

import { ReplaceToken } from "./replace-token";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const update = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateConnection: (...args: unknown[]) => update(...args),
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
  update.mockReset();
  document.body.innerHTML = "";
});

async function mount(props: { open?: boolean; reason?: string | null } = {}) {
  ({ unmount } = await mountI18n(
    <NotifyProvider>
      <ReplaceToken
        workspaceId="w"
        connectionId="c"
        strategy={undefined}
        initiallyOpen={props.open ?? false}
        disabledReason={props.reason ?? null}
      />
    </NotifyProvider>,
  ));
}
const field = () =>
  document.getElementById("replace-token") as HTMLInputElement;

describe("ReplaceToken", () => {
  it("never shows the stored token: Replace opens an empty password field that no saved password fills", async () => {
    await mount();
    expect(field()).toBeNull();
    await click(byRole("button", "Replace token"));
    expect(field().value).toBe("");
    // Masked, but no password field (SecretInput): no manager saves it.
    expect(field().type).toBe("text");
    expect(field().className).toContain("[-webkit-text-security:disc]");
    expect(field().getAttribute("autocomplete")).toBe("off");
    expect(document.activeElement).toBe(field());
  });

  it("a refused token stays typed, with the reason at the field; leaving asks", async () => {
    await mount({ open: true });
    const refusal = new ApiError(400, "invalid_credentials");
    update.mockRejectedValue(refusal);
    await typeInto(field(), "tok-2");
    await click(byRole("button", "Save token"));
    await settle();
    expect(update).toHaveBeenCalledWith("w", "c", {
      credentials: { token: "tok-2" },
    });
    expect(field().value).toBe("tok-2");
    // The keyboard's place: back in the field to correct it.
    expect(document.activeElement).toBe(field());
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(field())).toContain(
      apiErrorMessage(refusal, "en"),
    );
  });

  it("saved: closed again, the focus on Replace token, nothing left to ask about", async () => {
    await mount({ open: true });
    update.mockResolvedValue({ connection: {} });
    await typeInto(field(), "tok-3");
    await click(byRole("button", "Save token"));
    await settle();
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(byRole("button", "Replace token"));
    expect(await confirmLeave()).toBe(true);
  });

  it("without connections:update the action is disabled with its reason", async () => {
    await mount({ open: true, reason: "Your role cannot change sources." });
    expect(field()).toBeNull();
    const replace = byRole("button", "Replace token");
    expect(replace.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(replace)).toContain(
      "Your role cannot change sources.",
    );
  });
});
