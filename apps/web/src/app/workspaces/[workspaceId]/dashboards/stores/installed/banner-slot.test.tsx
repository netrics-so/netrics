// @vitest-environment jsdom
import { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { Banner } from "@netrics/ui/components/banner";

import { BannerSlot, PageNoteSlot, type PageNote } from "./banner-slot";

/*
 * The installed App Portfolio's one Banner: when a tab's own Banner comes
 * from an answer (a fetch), the page's note gives way in the same frame,
 * never one frame with two Banners. Rendered as the browser renders an
 * answer's update (not inside act, which runs every effect at once): the
 * DOM is read at the end of each task, before the browser could paint.
 */

const note: PageNote = { tone: "info", title: "The app slides follow." };
let root: Root | null = null;
let container: HTMLElement | null = null;
afterEach(() => {
  root?.unmount();
  container?.remove();
  root = null;
  container = null;
});

/** A tab whose Banner arrives with an answer, after it mounted. */
function Tab({ answer }: { answer: Promise<void> }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void answer.then(() => setFailed(true));
  }, [answer]);
  return (
    <BannerSlot
      note={null}
      urgent={
        failed ? (
          <Banner tone="error" role="alert" title="Applying failed" />
        ) : null
      }
    />
  );
}

const banners = () =>
  container!.querySelectorAll('[data-slot="banner"]').length;

describe("BannerSlot", () => {
  it("a tab's Banner from an answer: the page's note is a quiet line in the same frame", async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = false;
    container = document.createElement("div");
    document.body.append(container);
    let arrive: () => void = () => {};
    const answer = new Promise<void>((resolve) => (arrive = resolve));
    root = createRoot(container);
    root.render(
      <PageNoteSlot note={note}>
        <Tab answer={answer} />
      </PageNoteSlot>,
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(banners()).toBe(1);
    // What each task leaves on screen, from the answer on.
    const frames: number[] = [];
    const observer = new MutationObserver(() => frames.push(banners()));
    observer.observe(container, { childList: true, subtree: true });
    arrive();
    for (let i = 0; i < 50; i++) {
      if (container.querySelector('[data-testid="install-note-line"]')) break;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    observer.disconnect();
    expect(
      container.querySelector('[data-testid="install-note-line"]'),
    ).not.toBeNull();
    expect(frames.length).toBeGreaterThan(0);
    expect(Math.max(...frames)).toBe(1);
  });

  it("the tab's Banner gone: the quiet line goes, the page's note is its Banner again", async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.append(container);
    let setUrgent: (value: boolean) => void = () => {};
    function Toggle() {
      const [urgent, set] = useState(true);
      setUrgent = set;
      return (
        <BannerSlot
          note={null}
          urgent={urgent ? <Banner tone="error" title="Failed" /> : null}
        />
      );
    }
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <PageNoteSlot note={note}>
          <Toggle />
        </PageNoteSlot>,
      ),
    );
    const line = () =>
      container!.querySelector('[data-testid="install-note-line"]');
    const pageNote = () =>
      container!.querySelector('[data-testid="install-note"]');
    expect(line()?.textContent).toBe(note.title);
    expect(pageNote()).toBeNull();
    await act(async () => setUrgent(false));
    expect(line()).toBeNull();
    expect(pageNote()?.textContent).toContain(note.title);
    expect(banners()).toBe(1);
  });
});
