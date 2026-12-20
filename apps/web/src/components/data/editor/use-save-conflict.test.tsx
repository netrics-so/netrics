// @vitest-environment jsdom
import { act, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { useLeaveGuard } from "@/lib/leave-guard";
import { click, settle } from "@/test/interact";
import { byRole, queryByRole } from "@/test/roles";

import { useSaveConflict } from "./use-save-conflict";

/**
 * The save conflict pattern every editor shares (#1207): a save the
 * server refuses because someone else saved first keeps the draft, and a
 * Banner offers "Load theirs" (after a question) or "Save mine anyway"
 * (naming the version the server has now). Run here on a small editor
 * of one text against a fake server that refuses a stale version.
 */

type Stored = { version: number; text: string };
const conflict = () => new ApiError(409, "version_conflict");

/** A server that keeps one record and refuses a save naming an old version. */
function fakeServer(start: Stored) {
  const server = {
    stored: { ...start },
    /** Someone else saves. */
    theirs(text: string) {
      server.stored = { version: server.stored.version + 1, text };
    },
    read: vi.fn(async () => ({ ...server.stored })),
    save: vi.fn(async (version: number, text: string) => {
      if (version !== server.stored.version) throw conflict();
      server.stored = { version: version + 1, text };
      return { ...server.stored };
    }),
  };
  return server;
}
type Server = ReturnType<typeof fakeServer>;

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

type View = {
  text: string;
  dirty: boolean;
  base: Stored;
  error: string | null;
  setText(text: string): void;
  save(): Promise<void>;
};

async function open(server: Server) {
  const view: { current: View | null } = { current: null };
  function Editor() {
    const [base, setBase] = useState<Stored>(server.stored);
    const [text, setText] = useState(base.text);
    const [error, setError] = useState<string | null>(null);
    const dirty = text !== base.text;
    const latest = useRef(text);
    latest.current = text;
    const conflict = useSaveConflict({
      errorText: () => "It failed",
      overwrite: async () => {
        const current = await server.read();
        setBase(await server.save(current.version, latest.current));
      },
      load: async () => {
        const current = await server.read();
        setBase(current);
        setText(current.text);
      },
    });
    async function save() {
      if (conflict.intercept()) return;
      setError(null);
      try {
        setBase(await server.save(base.version, text));
      } catch (failure) {
        if (!conflict.report(failure)) setError("It failed");
      }
    }
    const leave = useLeaveGuard(dirty, undefined, { history: true });
    view.current = { text, dirty, base, error, setText, save };
    return (
      <>
        {conflict.banner}
        {error ? <p role="alert">{error}</p> : null}
        <input aria-label="Text" value={text} readOnly />
        {leave}
      </>
    );
  }
  mounted = await mountI18n(<Editor />);
  await settle();
  const get = () => view.current!;
  return {
    get,
    type: (text: string) => act(async () => get().setText(text)),
    save: async () => {
      await act(async () => {
        await get().save();
      });
      await settle();
    },
  };
}

const TITLE = "Someone else saved this meanwhile";
const banner = () => queryByRole("alert", new RegExp(TITLE));
const action = (name: "Load theirs" | "Save mine anyway") =>
  byRole("button", name, banner()!);
const answer = async (name: "Discard and load" | "Keep my changes") => {
  await click(byRole("button", name, byRole("alertdialog")));
  await settle();
};
/** Whether reloading the page would be asked about. */
const asksOnUnload = () => {
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  return unload.defaultPrevented;
};

/** An editor whose draft "mine" meets a save of "theirs" by someone else. */
async function conflicted() {
  const server = fakeServer({ version: 1, text: "original" });
  const view = await open(server);
  await view.type("mine — typed, with ünïcödé  and two spaces");
  server.theirs("theirs");
  await view.save();
  return { server, view };
}

describe("useSaveConflict", () => {
  it("keeps the draft byte for byte and shows the Banner, focused, as one alert", async () => {
    const { view } = await conflicted();
    expect(view.get().text).toBe("mine — typed, with ünïcödé  and two spaces");
    expect(view.get().dirty).toBe(true);
    expect(view.get().error).toBe(null);
    const shown = banner();
    expect(shown).not.toBeNull();
    expect(shown!.getAttribute("role")).toBe("alert");
    expect(document.activeElement).toBe(shown);
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(action("Load theirs")).toBeTruthy();
    expect(action("Save mine anyway")).toBeTruthy();
  });

  it("Load theirs asks first, then loads their version, clean, and the Banner goes", async () => {
    const { server, view } = await conflicted();
    await click(action("Load theirs"));
    expect(byRole("alertdialog")).toBeTruthy();
    expect(server.read).not.toHaveBeenCalled();
    await answer("Discard and load");
    expect(view.get().text).toBe("theirs");
    expect(view.get().dirty).toBe(false);
    expect(banner()).toBeNull();
    // Nothing of mine was sent.
    expect(server.stored).toEqual({ version: 2, text: "theirs" });
  });

  it("cancelling that question keeps the draft and the Banner", async () => {
    const { server, view } = await conflicted();
    await click(action("Load theirs"));
    await answer("Keep my changes");
    expect(server.read).not.toHaveBeenCalled();
    expect(view.get().text).toBe("mine — typed, with ünïcödé  and two spaces");
    expect(view.get().dirty).toBe(true);
    expect(banner()).not.toBeNull();
  });

  it("Save mine anyway saves the draft naming the version the server has now", async () => {
    const { server, view } = await conflicted();
    await click(action("Save mine anyway"));
    expect(server.save).toHaveBeenLastCalledWith(
      2,
      "mine — typed, with ünïcödé  and two spaces",
    );
    expect(server.stored).toEqual({
      version: 3,
      text: "mine — typed, with ünïcödé  and two spaces",
    });
    expect(view.get().dirty).toBe(false);
    expect(banner()).toBeNull();
  });

  it("keeps editing possible under the Banner; Save mine anyway sends what is shown then", async () => {
    const { server, view } = await conflicted();
    await view.type("mine, edited after the conflict");
    expect(banner()).not.toBeNull();
    await click(action("Save mine anyway"));
    expect(server.stored.text).toBe("mine, edited after the conflict");
  });

  it("shows the Banner again when a third person saved before Save mine anyway arrived", async () => {
    const { server, view } = await conflicted();
    // Between the read of the current version and the save: someone else.
    server.read.mockImplementationOnce(async () => {
      const read = { ...server.stored };
      server.theirs("a third one");
      return read;
    });
    await click(action("Save mine anyway"));
    expect(server.stored.text).toBe("a third one");
    expect(view.get().dirty).toBe(true);
    expect(banner()).not.toBeNull();
    expect(document.activeElement).toBe(banner());
    // The next try names the newest version.
    await click(action("Save mine anyway"));
    expect(server.stored).toEqual({
      version: 4,
      text: "mine — typed, with ünïcödé  and two spaces",
    });
    expect(banner()).toBeNull();
  });

  it("sends once for a double click on Save mine anyway", async () => {
    const { server } = await conflicted();
    const button = action("Save mine anyway");
    await act(async () => {
      button.click();
      button.click();
    });
    await settle();
    expect(server.read).toHaveBeenCalledTimes(1);
    expect(server.save).toHaveBeenCalledTimes(2); // the conflicted one, then mine
  });

  it("does not overwrite on the editor's own Save while the choice is open: it shows the choice again", async () => {
    const { server, view } = await conflicted();
    (document.activeElement as HTMLElement | null)?.blur();
    await view.save();
    expect(server.save).toHaveBeenCalledTimes(1);
    expect(server.stored.text).toBe("theirs");
    expect(banner()).not.toBeNull();
    expect(document.activeElement).toBe(banner());
  });

  it("shows any other failure as the normal error, not the conflict Banner", async () => {
    const server = fakeServer({ version: 1, text: "a" });
    server.save.mockRejectedValueOnce(new ApiError(503, "unavailable"));
    const view = await open(server);
    await view.type("b");
    await view.save();
    expect(banner()).toBeNull();
    expect(view.get().error).toBe("It failed");
    expect(view.get().text).toBe("b");
    expect(view.get().dirty).toBe(true);
  });

  it("keeps the Banner with the failure when Save mine anyway fails otherwise", async () => {
    const { server, view } = await conflicted();
    server.save.mockRejectedValueOnce(new ApiError(503, "unavailable"));
    await click(action("Save mine anyway"));
    expect(banner()).not.toBeNull();
    expect(banner()!.textContent).toContain("It failed");
    expect(view.get().dirty).toBe(true);
  });

  it("the leave guard asks while the conflicted draft is unsaved, and not after Save mine anyway", async () => {
    await conflicted();
    expect(asksOnUnload()).toBe(true);
    await click(action("Save mine anyway"));
    expect(asksOnUnload()).toBe(false);
  });

  it("the leave guard asks while the conflicted draft is unsaved, and not after Load theirs", async () => {
    await conflicted();
    expect(asksOnUnload()).toBe(true);
    await click(action("Load theirs"));
    await answer("Discard and load");
    expect(asksOnUnload()).toBe(false);
  });
});

describe("useSaveConflict in German", () => {
  it("names the choice with the informal du", async () => {
    const server = fakeServer({ version: 1, text: "a" });
    const view = await (async () => {
      const result: { save?: () => Promise<void> } = {};
      function Editor() {
        const conflict = useSaveConflict({
          errorText: () => "",
          overwrite: async () => {},
          load: async () => {},
        });
        result.save = async () => {
          try {
            await server.save(0, "b");
          } catch (failure) {
            conflict.report(failure);
          }
        };
        return <>{conflict.banner}</>;
      }
      mounted = await mountI18n(<Editor />, "de");
      return result;
    })();
    await act(async () => view.save!());
    await settle();
    const shown = byRole(
      "alert",
      /Jemand anderes hat das inzwischen gespeichert/,
    );
    expect(shown.textContent).toContain("Deine Änderungen");
    expect(byRole("button", "Neu laden", shown)).toBeTruthy();
    expect(byRole("button", "Trotzdem speichern", shown)).toBeTruthy();
  });
});
