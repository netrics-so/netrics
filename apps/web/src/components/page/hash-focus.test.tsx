// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { releaseHistoryGuard, useLeaveGuard } from "@/lib/leave-guard";

import { HashFocus } from "./hash-focus";

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

const frames = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });

function Page() {
  return (
    <>
      <HashFocus ids={["danger-zone"]} />
      <a href="#danger-zone">Delete…</a>
      <a href="#other">Other</a>
      <section id="danger-zone">
        <h2>Danger zone</h2>
      </section>
      <section id="other">
        <h2>Other</h2>
      </section>
    </>
  );
}

describe("HashFocus", () => {
  it("opened on #danger-zone: its heading has the focus", async () => {
    Element.prototype.scrollIntoView = () => {};
    window.history.replaceState(null, "", "/#danger-zone");
    ({ unmount } = await mountI18n(<Page />));
    await frames();
    expect(document.activeElement?.textContent).toBe("Danger zone");
    expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
  });

  it("a malformed hash is ignored, without an error", async () => {
    Element.prototype.scrollIntoView = () => {};
    window.history.replaceState(null, "", "/#%E0%A4");
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => errors.push(event.error);
    window.addEventListener("error", onError);
    try {
      ({ unmount } = await mountI18n(<Page />));
      await frames();
      expect(errors).toEqual([]);
      expect(document.activeElement).toBe(document.body);
    } finally {
      window.removeEventListener("error", onError);
    }
  });

  it("a link to it moves the focus there; other anchors are left alone", async () => {
    Element.prototype.scrollIntoView = () => {};
    ({ unmount } = await mountI18n(<Page />));
    await frames();
    expect(document.activeElement).toBe(document.body);
    const [toDanger, toOther] = [...document.querySelectorAll("a")];
    await act(async () => toOther!.click());
    await frames();
    expect(document.activeElement).toBe(document.body);
    await act(async () => toDanger!.click());
    await frames();
    expect(document.activeElement?.textContent).toBe("Danger zone");
  });

  it("a leave guard's own history step (its extra entry taken back) moves no focus", async () => {
    Element.prototype.scrollIntoView = () => {};
    await new Promise((resolve) => setTimeout(resolve, 100));
    window.history.replaceState(null, "", "/settings#danger-zone");
    let setDirty: (dirty: boolean) => void = () => {};
    function Guarded() {
      const [dirty, set] = useState(false);
      setDirty = set;
      return (
        <>
          {useLeaveGuard(dirty, undefined, { history: true })}
          <button type="button">Replace key</button>
        </>
      );
    }
    ({ unmount } = await mountI18n(
      <>
        <Page />
        <Guarded />
      </>,
    ));
    await frames();
    expect(document.activeElement?.textContent).toBe("Danger zone");
    const opener = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Replace key",
    )!;
    await act(async () => setDirty(true));
    await frames();
    opener.focus();
    // Saved: the guard takes its extra entry back (a popstate, same URL).
    await act(async () => setDirty(false));
    for (let i = 0; i < 5; i++) await frames();
    expect(window.location.hash).toBe("#danger-zone");
    expect(document.activeElement).toBe(opener);
    await releaseHistoryGuard();
  });
});
