// @vitest-environment jsdom
import { Modal } from "@netrics/ui/components/modal";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { renderHook } from "../test-hook";
import { STUDIO_BANNER, useSaveFocus } from "./use-save-focus";

// The focus across a save (#1457's Studio half; spec "Focus across a
// save"): a save makes the rail, the stage and the inspector inert, the
// browser takes the focus from the field; afterwards it goes back there,
// or to the heading when the field is gone.

let hook: Awaited<ReturnType<typeof mountFocus>> | null = null;
afterEach(async () => {
  await hook?.unmount();
  hook = null;
  document.body.innerHTML = "";
});

const heading = () => {
  const h1 = document.createElement("h1");
  h1.tabIndex = -1;
  document.body.append(h1);
  return h1;
};

function mountFocus(fallback: () => void) {
  return renderHook(
    ({ frozen }: { frozen: boolean }) => useSaveFocus(frozen, fallback),
    { frozen: false },
  );
}

/** A text field in a region that turns inert while the save runs. */
function fieldInRegion() {
  const region = document.createElement("div");
  const field = document.createElement("input");
  region.append(field);
  document.body.append(region);
  return { region, field };
}

describe("useSaveFocus", () => {
  it("Cmd/Ctrl+S from a field gives the focus back to that field after the save", async () => {
    const h1 = heading();
    const fallback = vi.fn(() => h1.focus());
    const { region, field } = fieldInRegion();
    hook = await mountFocus(fallback);
    field.focus();
    field.value = "North side";
    // Cmd/Ctrl+S: the editor freezes, the region turns inert, and the
    // browser takes the focus (jsdom does not, so the test does).
    await hook.rerender({ frozen: true });
    region.setAttribute("inert", "");
    field.blur();
    expect(document.activeElement).toBe(document.body);
    // The answer: the editor thaws.
    region.removeAttribute("inert");
    await hook.rerender({ frozen: false });
    await hook.flush();
    expect(document.activeElement).toBe(field);
    expect(fallback).not.toHaveBeenCalled();
  });

  it("a field gone after the save falls back to the heading", async () => {
    const h1 = heading();
    const fallback = vi.fn(() => h1.focus());
    const { region, field } = fieldInRegion();
    hook = await mountFocus(fallback);
    field.focus();
    await hook.rerender({ frozen: true });
    // The save's answer re-renders without that field.
    region.remove();
    await hook.rerender({ frozen: false });
    await hook.flush();
    expect(fallback).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(h1);
  });

  it("the banner's Try again, gone with its banner: the heading", async () => {
    const h1 = heading();
    const banner = document.createElement("div");
    banner.setAttribute(STUDIO_BANNER, "");
    const retry = document.createElement("button");
    banner.append(retry);
    document.body.append(banner);
    hook = await mountFocus(() => h1.focus());
    retry.focus();
    await hook.rerender({ frozen: true });
    banner.remove();
    await hook.rerender({ frozen: false });
    await hook.flush();
    expect(document.activeElement).toBe(h1);
  });

  it("a refused save: the banner that took the focus keeps it", async () => {
    const h1 = heading();
    const fallback = vi.fn(() => h1.focus());
    const { region, field } = fieldInRegion();
    hook = await mountFocus(fallback);
    field.focus();
    await hook.rerender({ frozen: true });
    region.setAttribute("inert", "");
    field.blur();
    // The answer is a conflict: the banner shows and takes the focus.
    const banner = document.createElement("div");
    banner.setAttribute(STUDIO_BANNER, "");
    banner.tabIndex = -1;
    document.body.append(banner);
    banner.focus();
    region.removeAttribute("inert");
    await hook.rerender({ frozen: false });
    await hook.flush();
    expect(document.activeElement).toBe(banner);
    expect(fallback).not.toHaveBeenCalled();
  });

  for (const state of ["disabled", "still inert"] as const) {
    it(`a field ${state} after the save falls back to the heading`, async () => {
      const h1 = heading();
      const fallback = vi.fn(() => h1.focus());
      const { region, field } = fieldInRegion();
      hook = await mountFocus(fallback);
      field.focus();
      await hook.rerender({ frozen: true });
      region.setAttribute("inert", "");
      field.blur();
      if (state === "disabled") {
        region.removeAttribute("inert");
        field.disabled = true;
      }
      await hook.rerender({ frozen: false });
      await hook.flush();
      expect(fallback).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(h1);
    });
  }

  it("a place chosen meanwhile stands", async () => {
    const h1 = heading();
    const fallback = vi.fn(() => h1.focus());
    const { field } = fieldInRegion();
    const other = document.createElement("button");
    document.body.append(other);
    hook = await mountFocus(fallback);
    field.focus();
    await hook.rerender({ frozen: true });
    other.focus();
    await hook.rerender({ frozen: false });
    await hook.flush();
    expect(document.activeElement).toBe(other);
    expect(fallback).not.toHaveBeenCalled();
  });

  describe("the wait for a closing layer is cancelled", () => {
    /**
     * A question open as the save answers: the focus waits for it. It
     * closes by leaving the page (jsdom runs no closing animation, so
     * Base UI keeps a closed popup in the document).
     */
    async function openQuestion() {
      const shown = await mountI18n(
        <Modal
          open
          onOpenChange={() => {}}
          title="Load theirs?"
          footer={<button type="button">Keep mine</button>}
        />,
      );
      return {
        close: async () => {
          await shown.unmount();
          await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 20));
          });
        },
      };
    }

    it("(the wait itself: once the question closes, the fallback runs)", async () => {
      const fallback = vi.fn();
      const { region, field } = fieldInRegion();
      hook = await mountFocus(fallback);
      field.focus();
      await hook.rerender({ frozen: true });
      region.remove();
      const question = await openQuestion();
      await hook.rerender({ frozen: false });
      await hook.flush();
      expect(fallback).not.toHaveBeenCalled();
      await question.close();
      expect(fallback).toHaveBeenCalledOnce();
    });

    it("when the Studio goes while it waits", async () => {
      const fallback = vi.fn();
      const { region, field } = fieldInRegion();
      hook = await mountFocus(fallback);
      field.focus();
      await hook.rerender({ frozen: true });
      region.remove();
      const question = await openQuestion();
      await hook.rerender({ frozen: false });
      await hook.flush();
      // Waiting for the question; the Studio goes meanwhile.
      await hook.unmount();
      hook = null;
      await question.close();
      expect(fallback).not.toHaveBeenCalled();
    });

    it("when the next save starts while it waits", async () => {
      const fallback = vi.fn();
      const { region, field } = fieldInRegion();
      hook = await mountFocus(fallback);
      field.focus();
      await hook.rerender({ frozen: true });
      region.remove();
      const question = await openQuestion();
      await hook.rerender({ frozen: false });
      await hook.flush();
      // Another save starts before the question closes.
      await hook.rerender({ frozen: true });
      await question.close();
      expect(fallback).not.toHaveBeenCalled();
    });
  });
});
