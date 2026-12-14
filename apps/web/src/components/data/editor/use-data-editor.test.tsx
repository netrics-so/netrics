// @vitest-environment jsdom
import { act, startTransition, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useDataEditor, type Opener } from "./use-data-editor";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const PAGE = "/workspaces/workspace/data";
const A = "00000000-0000-4000-8000-0000000000a1";
const B = "00000000-0000-4000-8000-0000000000b2";
const definition = {
  version: 1 as const,
  datasets: [],
  relationships: [],
  dimensions: [],
  measures: [],
};
const model = (id: string, name: string) => ({
  id,
  name,
  definition,
  projectId: null,
  version: 1,
  publishedVersion: 1,
  hasUnpublishedChanges: false,
  inputsDiffer: false,
  updatedAt: "2026-11-14T00:00:00.000Z",
});
const DATA = {
  sources: [],
  preparations: [],
  models: [model(A, "Alpha"), model(B, "Beta")],
};

let root: Root | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  window.history.replaceState(null, "", "/");
});

describe("useDataEditor: the row an item was opened from", () => {
  it("keeps it for the session even when React renders the start again (a render set aside), and uses it up once shown (#1141)", async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    window.history.replaceState(null, "", `${PAGE}?section=models`);
    // As DataWorkspace keeps it: set by the list's link, read by the
    // editor's start.
    const opener: { current: Opener | null } = { current: null };
    const seen: (Opener | null)[] = [];
    // Something later in the tree that is not ready the first time the
    // new URL renders: React sets that render aside and renders again
    // once it is (as a navigation's render can be).
    let ready: () => void = () => {};
    let pending: Promise<void> | null = null;
    function Later({ wait }: { wait: boolean }) {
      if (wait && pending) throw pending;
      return null;
    }
    let rerender = () => {};
    function Harness() {
      const [, setTick] = useState(0);
      rerender = () => setTick((tick) => tick + 1);
      const editor = useDataEditor({
        workspaceId: "workspace",
        data: DATA,
        openRecord: null,
        pickerSources: [],
        messageOf: () => "failed",
        readOpener: () => opener.current,
        dropOpener: () => {
          opener.current = null;
        },
        writeUrl: () => {},
        openedHere: () => true,
      });
      if (editor.session) seen.push(editor.session.opener);
      return <Later wait={editor.session !== null} />;
    }
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root!.render(<Harness />));
    expect(seen).toEqual([]);

    // The list opens Alpha from its row: Beta is the row after it.
    opener.current = { rowId: A, next: B, previous: null, scroll: 0 };
    window.history.pushState(null, "", `${PAGE}?model=${A}`);
    pending = new Promise<void>((resolve) => {
      ready = () => {
        pending = null;
        resolve();
      };
    });
    await act(async () => startTransition(() => rerender()));
    // Set aside: nothing shown yet, and the row is still there.
    expect(opener.current).not.toBeNull();
    await act(async () => ready());

    expect(seen.length).toBeGreaterThan(0);
    expect(seen.at(-1)).toEqual({
      rowId: A,
      next: B,
      previous: null,
      scroll: 0,
    });
    // Used up once the session shows: a later start does not get it.
    expect(opener.current).toBeNull();
  });
});
