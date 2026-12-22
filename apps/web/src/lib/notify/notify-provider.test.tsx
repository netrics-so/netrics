// @vitest-environment jsdom
import { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NoticeAnnouncer } from "@/components/shell/notice-parts";
import {
  ANNOUNCE_AFTER_MS,
  OutsideShellNotices,
} from "@/components/shell/outside-shell-notices";
import { WEB_CATALOGS } from "@/lib/i18n/catalogs";
import { I18nProvider } from "@/lib/i18n/client";

import { NOTICE_MS, type Notice } from "./notice-queue";
import {
  endNoticeSession,
  NotifyProvider,
  RESUME_MS,
  useNoticeView,
  useNotify,
  useShellNotices,
  type NoticeHandle,
  type NoticeView,
} from "./notify-provider";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// An entry or site page: OutsideShellNotices draws nothing on a wall
// screen (lib/screen-surface.ts).
vi.mock("next/navigation", () => ({ usePathname: () => "/status" }));

let notify: (notice: Notice) => NoticeHandle;
let view: NoticeView;

function Probe() {
  notify = useNotify();
  view = useNoticeView();
  return null;
}

let root: Root | null = null;
let container: HTMLElement;

async function mount(ui = <Probe />) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(ui));
}

async function unmount() {
  await act(async () => root?.unmount());
  root = null;
}

const success = (title: string): Notice => ({ kind: "success", title });
const shown = () => view.current?.notice.title ?? null;

async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  // The pause between two notices: --dur-slow of the page.
  document.documentElement.style.setProperty("--dur-slow", "400ms");
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  document.documentElement.style.removeProperty("--dur-slow");
});

describe("NotifyProvider", () => {
  it("shows a success for NOTICE_MS, then rests", async () => {
    await mount(
      <NotifyProvider>
        <Probe />
      </NotifyProvider>,
    );
    await act(async () => void notify(success("Saved")));
    expect(shown()).toBe("Saved");
    await advance(NOTICE_MS - 1);
    expect(shown()).toBe("Saved");
    await advance(1);
    expect(shown()).toBeNull();
  });

  it("keeps progress until it is updated, then times the update", async () => {
    await mount(
      <NotifyProvider>
        <Probe />
      </NotifyProvider>,
    );
    let handle!: NoticeHandle;
    await act(async () => {
      handle = notify({ kind: "progress", title: "Syncing" });
    });
    await advance(NOTICE_MS * 4);
    expect(view.current?.notice.kind).toBe("progress");
    await act(async () => handle.update(success("Synced")));
    expect(shown()).toBe("Synced");
    await advance(NOTICE_MS);
    expect(shown()).toBeNull();
  });

  it("rests for --dur-slow between two queued notices", async () => {
    await mount(
      <NotifyProvider>
        <Probe />
      </NotifyProvider>,
    );
    await act(async () => {
      notify(success("a"));
      notify(success("b"));
    });
    await advance(NOTICE_MS);
    expect(shown()).toBeNull();
    await advance(400);
    expect(shown()).toBe("b");
    // b's own time starts when it shows.
    await advance(NOTICE_MS - 1);
    expect(shown()).toBe("b");
    await advance(1);
    expect(shown()).toBeNull();
  });

  it("follows at once without the pause when motion is reduced", async () => {
    document.documentElement.style.setProperty("--dur-slow", "0ms");
    await mount(
      <NotifyProvider>
        <Probe />
      </NotifyProvider>,
    );
    await act(async () => {
      notify(success("a"));
      notify(success("b"));
    });
    await advance(NOTICE_MS);
    expect(shown()).toBe("b");
  });

  it("holds the time while held, and leaves at least RESUME_MS after", async () => {
    await mount(
      <NotifyProvider>
        <Probe />
      </NotifyProvider>,
    );
    await act(async () => void notify(success("Saved")));
    await advance(NOTICE_MS - 100);
    await act(async () => view.hold("hover", true));
    await act(async () => view.hold("focus", true));
    await advance(NOTICE_MS * 3);
    expect(shown()).toBe("Saved");
    await act(async () => view.hold("hover", false));
    await advance(NOTICE_MS);
    expect(shown()).toBe("Saved");
    await act(async () => view.hold("focus", false));
    await advance(RESUME_MS - 1);
    expect(shown()).toBe("Saved");
    await advance(1);
    expect(shown()).toBeNull();
  });

  it("a handle after its notice timed out or was dismissed does nothing", async () => {
    await mount(
      <NotifyProvider>
        <Probe />
      </NotifyProvider>,
    );
    let first!: NoticeHandle;
    await act(async () => {
      first = notify(success("first"));
    });
    await advance(NOTICE_MS);
    await act(async () => void notify(success("second")));
    await act(async () => {
      first.update(success("late"));
      first.dismiss();
    });
    expect(shown()).toBe("second");
  });

  it("a handle after the provider is gone does not throw", async () => {
    await mount(
      <NotifyProvider>
        <Probe />
      </NotifyProvider>,
    );
    let handle!: NoticeHandle;
    await act(async () => {
      handle = notify({ kind: "progress", title: "Syncing" });
    });
    const keptNotify = notify;
    await unmount();
    expect(() => {
      handle.update(success("Synced"));
      handle.dismiss();
      keptNotify(success("after")).update(success("x"));
    }).not.toThrow();
  });

  it("takes notices from children's mount effects", async () => {
    function Caller() {
      const callerNotify = useNotify();
      useEffect(() => {
        callerNotify(success("from a child"));
      }, [callerNotify]);
      return null;
    }
    await mount(
      <NotifyProvider>
        <Caller />
        <Probe />
      </NotifyProvider>,
    );
    expect(shown()).toBe("from a child");
  });

  it("does nothing outside a provider", async () => {
    await mount();
    let handle!: NoticeHandle;
    expect(() => {
      handle = notify(success("nowhere"));
      handle.update(success("x"));
      handle.dismiss();
    }).not.toThrow();
    expect(view.current).toBeNull();
  });

  it("does not time out a sticky notice", async () => {
    await mount(
      <NotifyProvider>
        <Probe />
      </NotifyProvider>,
    );
    let handle!: NoticeHandle;
    await act(async () => {
      handle = notify({ kind: "info", title: "Ready", sticky: true });
    });
    await advance(NOTICE_MS * 10);
    expect(shown()).toBe("Ready");
    await act(async () => handle.update(success("Done")));
    await advance(NOTICE_MS);
    expect(shown()).toBeNull();
  });
});

describe("who draws: the shell or OutsideShellNotices", () => {
  /**
   * A stand-in for the shell: it says it is mounted, draws the notice and
   * reads it out, as the shell's views do.
   */
  function Shell() {
    useShellNotices();
    const { current } = useNoticeView();
    return (
      <>
        <p data-testid="shell-view">{current?.notice.title}</p>
        <div data-testid="shell-announcer">
          <NoticeAnnouncer />
        </div>
      </>
    );
  }

  let setShell: (on: boolean) => void = () => {};
  function App({ shell }: { shell: boolean }) {
    const [on, set] = useState(shell);
    setShell = set;
    return (
      <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
        <NotifyProvider>
          {on ? <Shell /> : null}
          <Probe />
          <OutsideShellNotices />
        </NotifyProvider>
      </I18nProvider>
    );
  }

  const bar = () =>
    container.querySelector<HTMLElement>('[data-testid="bottom-notice"]');
  const shellView = () =>
    container.querySelector<HTMLElement>('[data-testid="shell-view"]');

  it("a notice pushed outside a shell is shown by OutsideShellNotices", async () => {
    await mount(<App shell={false} />);
    expect(bar()).toBeNull();
    await act(async () => void notify(success("Saved")));
    expect(bar()?.textContent).toContain("Saved");
    expect(
      bar()
        ?.querySelector('[data-testid="notice"]')
        ?.getAttribute("data-state"),
    ).toBe("notice");
    // Gone with the notice: nothing is left behind.
    await advance(NOTICE_MS);
    expect(bar()).toBeNull();
  });

  it("with a shell mounted OutsideShellNotices renders nothing and the shell's views show it", async () => {
    await mount(<App shell />);
    await act(async () => void notify(success("Saved")));
    expect(shellView()?.textContent).toBe("Saved");
    expect(bar()).toBeNull();
    // Only the shell's own announcer: none from OutsideShellNotices.
    expect(
      container.querySelectorAll('[data-testid="notice-announcer-polite"]'),
    ).toHaveLength(1);
    expect(
      container
        .querySelector('[data-testid="notice-announcer-polite"]')!
        .closest('[data-testid="shell-announcer"]'),
    ).not.toBeNull();
  });

  it("unmounting the shell hands over", async () => {
    await mount(<App shell />);
    await act(async () => {
      notify({ kind: "info", title: "Ready", sticky: true });
    });
    expect(bar()).toBeNull();
    await act(async () => setShell(false));
    expect(shellView()).toBeNull();
    expect(bar()?.textContent).toContain("Ready");
    // The shell's announcer read it out; the one outside does not again.
    await advance(ANNOUNCE_AFTER_MS);
    expect(
      container.querySelector('[data-testid="shell-announcer"]'),
    ).toBeNull();
    expect(polite()).toBe("");
    // And back: the shell takes it again.
    await act(async () => setShell(true));
    expect(shellView()?.textContent).toBe("Ready");
    expect(bar()).toBeNull();
  });

  const polite = () =>
    container.querySelector('[data-testid="notice-announcer-polite"]')
      ?.textContent ?? null;
  const assertive = () =>
    container.querySelector('[data-testid="notice-announcer-assertive"]')
      ?.textContent ?? null;
  const barTitle = () =>
    bar()
      ?.querySelector('[data-testid="notice"]')
      ?.getAttribute("data-state") === "notice"
      ? (bar()?.querySelector('[data-testid="notice-title"]')?.textContent ??
        null)
      : null;

  it("a success and an error pushed behind a sticky notice are both seen and announced, and the sticky notice returns, shown but not read out again", async () => {
    await mount(<App shell={false} />);
    await act(async () => {
      notify({ kind: "info", title: "Ready", sticky: true });
    });
    await advance(ANNOUNCE_AFTER_MS);
    expect(barTitle()).toBe("Ready");
    expect(polite()).toBe("Ready");

    await act(async () => {
      notify(success("Saved"));
      notify({ kind: "error", title: "Couldn't save" });
    });
    // At once, after the pill's rest: not after the sticky notice.
    await advance(400);
    expect(barTitle()).toBe("Saved");
    expect(polite()).toBe("Saved");
    await advance(NOTICE_MS + 400);
    expect(barTitle()).toBe("Couldn't save");
    expect(assertive()).toBe("Couldn't save");
    await advance(NOTICE_MS + 400);
    // Back, and still sticky; it was heard once, so it is not read again
    // after every result.
    expect(barTitle()).toBe("Ready");
    expect(polite()).toBe("");
    await advance(NOTICE_MS * 5);
    expect(barTitle()).toBe("Ready");
  });

  it("after the session ends no notice of it is shown or announced, and its late updates show nothing", async () => {
    await mount(<App shell />);
    let syncing!: NoticeHandle;
    const before = notify;
    await act(async () => {
      syncing = notify({ kind: "progress", title: "Syncing Marketing" });
      notify(success("Saved Revenue"));
    });
    expect(shellView()?.textContent).toBe("Syncing Marketing");

    // Signed out: the shell goes, the session's notices with it.
    await act(async () => {
      endNoticeSession();
      setShell(false);
    });
    await advance(ANNOUNCE_AFTER_MS);
    expect(view.current).toBeNull();
    expect(bar()).toBeNull();
    expect(container.textContent).not.toContain("Marketing");

    // The request settles later: its handle and its notify say nothing.
    await act(async () => {
      syncing.update(success("Synced Marketing"));
      before(success("Saved again")).update(success("x"));
    });
    await advance(ANNOUNCE_AFTER_MS + 400);
    expect(view.current).toBeNull();
    expect(bar()).toBeNull();

    // A notice of the signed-out page shows as usual.
    await act(async () => void notify(success("Link sent")));
    await advance(ANNOUNCE_AFTER_MS);
    expect(barTitle()).toBe("Link sent");
    expect(polite()).toBe("Link sent");
  });
});
