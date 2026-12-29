// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BUILTIN_THEME_KEYS,
  BUILTIN_THEMES,
  type BuiltinThemeKey,
} from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { NAVIGATION_GIVE_UP_MS } from "@/lib/navigation-give-up";
import { apiErrorsEn } from "@/messages/api-errors/en";
import { commonEn } from "@/messages/common/en";
import { settingsEn } from "@/messages/settings/en";

import { NewThemeFlyout } from "./new-theme-flyout";
import type { ThemeCard } from "./theme-rows";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

const createTheme = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createTheme: (...args: unknown[]) => createTheme(...args) as unknown,
}));

const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const t = settingsEn.themes.list;
const NAMES = settingsEn.themes.builtinNames;
const BUILTINS: ThemeCard[] = BUILTIN_THEME_KEYS.map(
  (key: BuiltinThemeKey) => ({
    id: key,
    name: NAMES[key],
    kind: "builtin",
    base: key,
    baseName: NAMES[key],
    failingPairs: 0,
    tokens: BUILTIN_THEMES[key].tokens,
  }),
);

/** The page's part: whether it is open, as the URL would say. */
let setOpen: (open: boolean) => void = () => {};
const changes: boolean[] = [];
function Page() {
  const [open, setShown] = useState(true);
  setOpen = setShown;
  return (
    <NewThemeFlyout
      workspaceId="w1"
      open={open}
      builtins={BUILTINS}
      onOpenChange={(next) => {
        changes.push(next);
        setShown(next);
      }}
    />
  );
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(async () => {
  push.mockClear();
  notify.mockClear();
  createTheme.mockReset();
  changes.length = 0;
  ({ unmount } = await mountI18n(<Page />));
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const flyout = () =>
  document.querySelector<HTMLElement>('[data-testid="new-theme-flyout"]');
const nameInput = () => flyout()!.querySelector<HTMLInputElement>("input")!;
const form = () => flyout()!.querySelector<HTMLFormElement>("form")!;
const radios = () => [...flyout()!.querySelectorAll('[role="radio"]')];
const button = (root: ParentNode, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (element) => element.textContent === text,
  )!;
const discardQuestion = () =>
  [...document.querySelectorAll('[data-slot="modal"]')].find((modal) =>
    modal.textContent?.includes(t.discardTitle),
  ) ?? null;

async function type(value: string) {
  const input = nameInput();
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submit(times = 1) {
  await act(async () => {
    for (let n = 0; n < times; n += 1) form().requestSubmit();
  });
  await settle();
}
const fieldError = () => {
  const ids = (nameInput().getAttribute("aria-describedby") ?? "").split(" ");
  return ids
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join("");
};

describe("NewThemeFlyout", () => {
  it("shows a taken name at the field and keeps the input", async () => {
    createTheme.mockRejectedValue(new ApiError(409, "theme_name_taken"));
    await type("Signal");
    await submit();
    expect(createTheme).toHaveBeenCalledTimes(1);
    expect(fieldError()).toContain(apiErrorsEn.apiErrors.theme_name_taken);
    expect(nameInput().getAttribute("aria-invalid")).toBe("true");
    expect(nameInput().value).toBe("Signal");
    expect(notify).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("tells another failure at the top of the form with the focus, keeps the input, and sends again", async () => {
    createTheme.mockRejectedValueOnce(new ApiError(500, "internal_error"));
    await type("Lobby night");
    await submit();
    // One place for a failed save in every flyout (FormFailure), not a
    // notice that goes away.
    expect(notify).not.toHaveBeenCalled();
    const alert = flyout()!.querySelector<HTMLElement>('[role="alert"]')!;
    expect(alert).not.toBeNull();
    expect(document.activeElement).toBe(alert);
    expect(nameInput().value).toBe("Lobby night");
    expect(flyout()).not.toBeNull();

    createTheme.mockResolvedValueOnce({ theme: { id: "t7" } });
    await submit();
    expect(createTheme).toHaveBeenCalledTimes(2);
    expect(push).toHaveBeenCalledWith("/workspaces/w1/settings/themes/t7");
  });

  it("sends once on a double submit", async () => {
    let answer: (value: unknown) => void = () => {};
    createTheme.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await type("Lobby night");
    await submit(2);
    expect(createTheme).toHaveBeenCalledTimes(1);
    expect(createTheme).toHaveBeenCalledWith("w1", {
      name: "Lobby night",
      base: "netrics_dark",
    });
    await act(async () => answer({ theme: { id: "t7" } }));
    await settle();
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("asks before Cancel or Escape drop what was typed, and closes at once when clean", async () => {
    // Clean: Cancel closes without a question.
    await act(async () => button(flyout()!, commonEn.common.cancel).click());
    await settle();
    expect(discardQuestion()).toBeNull();
    expect(changes).toEqual([false]);

    await act(async () => setOpen(true));
    await settle();
    await type("Half done");
    await act(async () => button(flyout()!, commonEn.common.cancel).click());
    await settle();
    expect(discardQuestion()).not.toBeNull();
    expect(changes).toEqual([false]);
    // Keep editing: the question goes, the input stays.
    await act(async () =>
      button(discardQuestion()!, commonEn.common.keepEditing).click(),
    );
    await settle(400);
    expect(discardQuestion()).toBeNull();
    expect(nameInput().value).toBe("Half done");

    // Escape in the form asks the same question.
    await act(async () => {
      nameInput().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle();
    expect(discardQuestion()).not.toBeNull();
    expect(changes).toEqual([false]);
    // Escape on the question is Keep editing: it goes, the work stays.
    await act(async () => {
      (document.activeElement ?? discardQuestion()!).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle(400);
    expect(discardQuestion()).toBeNull();
    expect(flyout()).not.toBeNull();
    expect(nameInput().value).toBe("Half done");
    expect(changes).toEqual([false]);

    await act(async () => {
      nameInput().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle();
    expect(discardQuestion()).not.toBeNull();
    await act(async () =>
      button(discardQuestion()!, commonEn.common.discard).click(),
    );
    await settle();
    expect(changes).toEqual([false, false]);
  });

  it("a navigation to the editor that never lands lets the flyout close again (given up)", async () => {
    createTheme.mockResolvedValueOnce({ theme: { id: "t7" } });
    await type("Lobby night");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await act(async () => {
        form().requestSubmit();
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(push).toHaveBeenCalledWith("/workspaces/w1/settings/themes/t7");
      // Still on its way: nothing closes it.
      await act(async () => button(flyout()!, commonEn.common.cancel).click());
      expect(changes).toEqual([]);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(NAVIGATION_GIVE_UP_MS);
      });
    } finally {
      vi.useRealTimers();
    }
    await act(async () => button(flyout()!, commonEn.common.cancel).click());
    expect(changes).toEqual([false]);
    // Made already: Create sends no second theme.
    expect(createTheme).toHaveBeenCalledTimes(1);
  });

  it("starts empty when it opens again", async () => {
    createTheme.mockRejectedValue(new ApiError(409, "theme_name_taken"));
    await type("Signal");
    await act(async () => {
      (radios()[2] as HTMLElement).click();
    });
    await submit();
    expect(fieldError()).not.toBe("");

    await act(async () => setOpen(false));
    await settle();
    await act(async () => setOpen(true));
    await settle();
    expect(nameInput().value).toBe("");
    expect(fieldError()).not.toContain(apiErrorsEn.apiErrors.theme_name_taken);
    expect(nameInput().getAttribute("aria-invalid")).not.toBe("true");
    expect(radios()[0]!.getAttribute("aria-checked")).toBe("true");
  });
});
