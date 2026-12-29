// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { click, settle } from "@/test/interact";
import { byRole, queryByRole } from "@/test/roles";

import {
  useDraftRecord,
  useUnsavedReport,
  type DraftApi,
  type DraftRecord,
  type DraftRecordOptions,
} from "./use-draft-record";

/**
 * The contract of the draft editors' shared state machine: what both the
 * preparation editor and the model editor do on save, publish, restore,
 * dirty, a conflict and a failed request, each run with the options each
 * editor passes (`model`: a clean draft that is the release is saved
 * again before it is published). Both share the name's rules (sent
 * trimmed on every path that sends it, refused when empty) and what is
 * unsaved: what differs from what the editor was opened with (#1240).
 */

type Record = DraftRecord & { text: string };
const ID = "00000000-0000-4000-8000-000000000001";
const record = (text: string, over: Partial<Record> = {}): Record => ({
  id: ID,
  text,
  version: 1,
  publishedVersion: null,
  hasUnpublishedChanges: false,
  inputsDiffer: false,
  ...over,
});
const conflict = () => new ApiError(409, "version_conflict");
const noImpact = {
  impact: {
    target: { kind: "preparation" as const, id: ID },
    preparations: [],
    models: [],
    measures: [],
    dashboards: [],
    screens: [],
    hidden: { preparations: 0, models: 0, dashboards: 0, screens: 0 },
    changedMeasureIds: null,
  },
};

/** An API whose saves bump the version, as the server's do. */
function fakeApi() {
  return {
    save: vi.fn(async (saved: Record | null, name: string) =>
      record(name, {
        version: (saved?.version ?? 0) + 1,
        publishedVersion: saved?.publishedVersion ?? null,
      }),
    ),
    impact: vi.fn(async () => noImpact),
    publish: vi.fn(async (saved: Record) => ({
      ...saved,
      publishedVersion: saved.version,
      hasUnpublishedChanges: false,
    })),
    restore: vi.fn(async (saved: Record, version: number) =>
      record(`v${version}`, {
        version: saved.version + 1,
        publishedVersion: saved.publishedVersion,
        hasUnpublishedChanges: version !== saved.publishedVersion,
      }),
    ),
    adoptLatestInputs: vi.fn(async (saved: Record, name: string) =>
      record(name, {
        version: saved.version + 1,
        publishedVersion: saved.publishedVersion,
      }),
    ),
    /** The draft as the server has it now: someone else's, at version 5. */
    current: vi.fn(async (saved: Record) =>
      record("theirs", {
        version: 5,
        publishedVersion: saved.publishedVersion,
      }),
    ),
  };
}
type FakeApi = ReturnType<typeof fakeApi>;

type Editor = "preparation" | "model";
/** The options each editor passes beside its serialisers and API. */
const EDITORS: {
  [E in Editor]: Partial<DraftRecordOptions<Record>>;
} = {
  preparation: {},
  model: {
    saveAgainBeforePublish: (saved) => saved.publishedVersion === saved.version,
  },
};

type Shown = ReturnType<typeof useDraftRecord<Record>> & {
  setText: (text: string) => void;
};
let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

async function open({
  editor,
  initial,
  api = fakeApi(),
  options = {},
}: {
  editor: Editor;
  initial: Record | null;
  api?: FakeApi;
  options?: Partial<DraftRecordOptions<Record>>;
}) {
  const view: { current: Shown | null } = { current: null };
  const onSaved = vi.fn();
  const onDirty = vi.fn();
  function Harness() {
    const [text, setText] = useState(initial?.text ?? "new");
    const draftApi: DraftApi<Record> = {
      save: (saved, name) => api.save(saved, name),
      impact: api.impact,
      publish: api.publish,
      restore: api.restore,
      adoptLatestInputs: (saved, name) => api.adoptLatestInputs(saved, name),
      current: api.current,
    };
    const draft = useDraftRecord<Record>({
      initial,
      name: text,
      title: text,
      signature: text,
      signatureOf: (saved) => saved.text,
      release: { current: text, of: (saved) => saved.text },
      inputs: { current: "[]", of: () => "[]" },
      api: draftApi,
      conflict: {
        isGone: (failure) =>
          failure instanceof ApiError && failure.code === "data_x_not_found",
        leave: { label: "Back to data", onLeave: () => {} },
      },
      onSaved,
      ...EDITORS[editor],
      ...options,
    });
    useUnsavedReport(draft.dirty, onDirty);
    view.current = { ...draft, setText };
    return (
      <>
        {draft.conflict.banner}
        {draft.confirmation.dialog}
      </>
    );
  }
  mounted = await mountI18n(<Harness />);
  await settle();
  const editorView = () => view.current!;
  return {
    api,
    onSaved,
    onDirty,
    get: editorView,
    type: async (text: string) => {
      await act(async () => editorView().setText(text));
    },
    /** Runs an action to its end. */
    run: async (action: () => Promise<void>) => {
      await act(async () => {
        await action();
      });
      await settle();
    },
    /** Starts an action that waits for the publish question. */
    start: async (action: () => Promise<void>) => {
      let pending: Promise<void> = Promise.resolve();
      await act(async () => {
        pending = action();
      });
      await settle();
      return () => act(async () => pending);
    },
  };
}

/** The open publish question's button. */
const answer = async (name: "Publish" | "Cancel") => {
  await click(byRole("button", name, byRole("dialog")));
  await settle();
};

const SAVED = "Draft saved";

describe.each<Editor>(["preparation", "model"])(
  "useDraftRecord with the %s editor's options",
  (editor) => {
    it("is dirty while what is shown differs from what is saved, and tells the host", async () => {
      const view = await open({ editor, initial: record("a") });
      expect(view.get().dirty).toBe(false);
      await view.type("b");
      expect(view.get().dirty).toBe(true);
      expect(view.onDirty).toHaveBeenLastCalledWith(true);
      // Back to what is saved: nothing to lose.
      await view.type("a");
      expect(view.get().dirty).toBe(false);
      expect(view.onDirty).toHaveBeenLastCalledWith(false);
    });

    it("does not count an untouched new draft as unsaved: unsaved is what differs from what it was opened with (#1240)", async () => {
      const view = await open({ editor, initial: null });
      expect(view.get().dirty).toBe(false);
      expect(view.onDirty).not.toHaveBeenCalledWith(true);
      // Saving it is still possible: it is not saved yet.
      expect(view.get().nothingToSave).toBe(false);
      await view.type("changed");
      expect(view.get().dirty).toBe(true);
      expect(view.onDirty).toHaveBeenLastCalledWith(true);
      // Back to what it was opened with: nothing to lose again.
      await view.type("new");
      expect(view.get().dirty).toBe(false);
      expect(view.onDirty).toHaveBeenLastCalledWith(false);
    });

    it("has nothing to save once saved and unchanged", async () => {
      const view = await open({ editor, initial: record("a") });
      expect(view.get().nothingToSave).toBe(true);
      await view.type("b");
      expect(view.get().nothingToSave).toBe(false);
    });

    it("sends the name trimmed on every path that sends it: save, publish, latest inputs (#1240)", async () => {
      const view = await open({
        editor,
        initial: record("a", { version: 3, publishedVersion: 2 }),
      });
      await view.type("  b  ");
      await view.run(() => view.get().save());
      expect(view.api.save).toHaveBeenLastCalledWith(
        expect.objectContaining({ version: 3 }),
        "b",
      );
      await view.type("  c ");
      const done = await view.start(() => view.get().publish());
      await answer("Publish");
      await done();
      expect(view.api.save).toHaveBeenLastCalledWith(
        expect.objectContaining({ version: 4 }),
        "c",
      );
      await view.run(() => view.get().restore());
      expect(view.api.adoptLatestInputs).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ version: 5 }),
        "c",
      );
    });

    it("refuses a name of spaces only as empty: nothing sent, the name's reason (#1240)", async () => {
      const view = await open({
        editor,
        initial: record("a", { version: 3, publishedVersion: 2 }),
      });
      expect(view.get().nameBlocked).toBe(undefined);
      await view.type("   ");
      expect(view.get().nameBlocked).toBe("Enter a name first.");
      await view.run(() => view.get().save());
      await view.run(() => view.get().publish());
      await view.run(() => view.get().restore());
      expect(view.api.save).not.toHaveBeenCalled();
      expect(view.api.adoptLatestInputs).not.toHaveBeenCalled();
      expect(view.api.publish).not.toHaveBeenCalled();
      expect(queryByRole("dialog")).toBe(null);
      expect(view.get().busy).toBe(null);
      expect(view.get().dirty).toBe(true);
    });

    it("saves: one request with the saved record, then clean, the host told, a notice", async () => {
      const view = await open({ editor, initial: record("a") });
      await view.type("b");
      await view.run(() => view.get().save());
      expect(view.api.save).toHaveBeenCalledTimes(1);
      expect(view.api.save.mock.calls[0]![0]).toMatchObject({ version: 1 });
      expect(view.get().record).toMatchObject({ text: "b", version: 2 });
      expect(view.get().dirty).toBe(false);
      expect(view.onSaved).toHaveBeenLastCalledWith(
        expect.objectContaining({ text: "b", version: 2 }),
      );
      expect(view.get().notice).toBe(SAVED);
      expect(view.get().busy).toBe(null);
    });

    it("saves a new draft without a record", async () => {
      const view = await open({ editor, initial: null });
      await view.type("first");
      await view.run(() => view.get().save());
      expect(view.api.save.mock.calls[0]![0]).toBe(null);
      expect(view.get().record).toMatchObject({ text: "first", version: 1 });
      expect(view.get().dirty).toBe(false);
    });

    it("sends one save for a double click", async () => {
      const view = await open({ editor, initial: record("a") });
      await view.type("b");
      await view.run(async () => {
        await Promise.all([view.get().save(), view.get().save()]);
      });
      expect(view.api.save).toHaveBeenCalledTimes(1);
    });

    it("sends nothing and changes nothing while it is not ready", async () => {
      const view = await open({
        editor,
        initial: record("a"),
        options: { ready: () => false },
      });
      await view.type("b");
      await view.run(() => view.get().save());
      await view.run(() => view.get().publish());
      expect(view.api.save).not.toHaveBeenCalled();
      expect(view.get().busy).toBe(null);
      expect(view.get().dirty).toBe(true);
    });

    it("publishes: saves first, asks with the impact, publishes the saved version", async () => {
      const view = await open({ editor, initial: record("a") });
      await view.type("b");
      const done = await view.start(() => view.get().publish());
      expect(view.get().busy).toBe("publish");
      expect(view.api.save).toHaveBeenCalledTimes(1);
      expect(view.api.impact).toHaveBeenCalledWith(
        expect.objectContaining({ version: 2 }),
      );
      await answer("Publish");
      await done();
      expect(view.api.publish).toHaveBeenCalledWith(
        expect.objectContaining({ version: 2 }),
      );
      expect(view.get().record).toMatchObject({ publishedVersion: 2 });
      expect(view.get().unpublishedChanges).toBe(false);
      expect(view.get().notice).toMatch(/^Published\./);
      expect(view.get().busy).toBe(null);
    });

    it("keeps the saved draft when the question is cancelled, and says it was saved", async () => {
      const view = await open({ editor, initial: record("a") });
      await view.type("b");
      const done = await view.start(() => view.get().publish());
      await answer("Cancel");
      await done();
      expect(view.api.publish).not.toHaveBeenCalled();
      expect(view.get().record).toMatchObject({ version: 2 });
      expect(view.get().dirty).toBe(false);
      expect(view.get().notice).toBe(SAVED);
    });

    it(
      editor === "model"
        ? "saves a clean draft that is the release again before publishing it"
        : "publishes a clean draft as it is saved",
      async () => {
        const live = record("a", { version: 3, publishedVersion: 3 });
        const view = await open({ editor, initial: live });
        const done = await view.start(() => view.get().publish());
        await answer("Publish");
        await done();
        expect(view.api.save).toHaveBeenCalledTimes(editor === "model" ? 1 : 0);
        expect(view.api.publish).toHaveBeenCalledWith(
          expect.objectContaining({ version: editor === "model" ? 4 : 3 }),
        );
      },
    );

    it("shows unpublished changes while the draft differs from the release, and none once back at it", async () => {
      const live = record("a", { version: 3, publishedVersion: 3 });
      const view = await open({ editor, initial: live });
      expect(view.get().unpublishedChanges).toBe(false);
      await view.type("b");
      expect(view.get().unpublishedChanges).toBe(true);
      await view.type("a");
      expect(view.get().unpublishedChanges).toBe(false);
    });

    it("routes a conflict into the save conflict choice: the draft stays, Save shows the choice again, Save mine anyway names the current version (#1207)", async () => {
      const api = fakeApi();
      api.save.mockRejectedValueOnce(conflict());
      const view = await open({ editor, initial: record("a"), api });
      await view.type("b");
      await view.run(() => view.get().save());
      expect(byRole("alert", /Someone else saved this meanwhile/)).toBeTruthy();
      expect(view.get().error).toBe(null);
      expect(view.get().dirty).toBe(true);
      expect(view.get().record).toMatchObject({ version: 1 });
      expect(view.get().busy).toBe(null);
      // The editor's own Save does not overwrite while the choice is open.
      await view.run(() => view.get().save());
      expect(api.save).toHaveBeenCalledTimes(1);
      const banner = byRole("alert", /Someone else saved this meanwhile/);
      await click(byRole("button", "Save mine anyway", banner));
      await settle();
      expect(api.current).toHaveBeenCalledTimes(1);
      expect(api.save).toHaveBeenLastCalledWith(
        expect.objectContaining({ version: 5 }),
        "b",
      );
      expect(view.get().record).toMatchObject({ version: 6, text: "b" });
      expect(view.get().dirty).toBe(false);
      expect(view.get().notice).toBe(SAVED);
      expect(queryByRole("alert", /Someone else saved/)).toBeNull();
    });

    it("routes a conflict of a publish's save into the choice; Load theirs asks, then shows theirs, clean (#1207)", async () => {
      const api = fakeApi();
      api.save.mockRejectedValueOnce(conflict());
      const onRestored = vi.fn();
      const view = await open({
        editor,
        initial: record("a"),
        api,
        options: { onRestored },
      });
      await view.type("b");
      await view.run(() => view.get().publish());
      const banner = byRole("alert", /Someone else saved this meanwhile/);
      await click(byRole("button", "Load theirs", banner));
      await click(byRole("button", "Discard and load", byRole("alertdialog")));
      await settle();
      expect(onRestored).toHaveBeenCalledWith(
        expect.objectContaining({ text: "theirs", version: 5 }),
      );
      expect(view.get().record).toMatchObject({ version: 5, text: "theirs" });
      await view.type("theirs");
      expect(view.get().dirty).toBe(false);
      expect(api.publish).not.toHaveBeenCalled();
      expect(queryByRole("alert", /Someone else saved/)).toBeNull();
    });

    it("a publish refused after its save says the draft is saved, not that it is lost (#1207 M-3)", async () => {
      const api = fakeApi();
      api.publish.mockRejectedValueOnce(conflict());
      const view = await open({ editor, initial: record("a"), api });
      await view.type("b");
      const done = await view.start(() => view.get().publish());
      await answer("Publish");
      await done();
      await settle();
      expect(byRole("alert", /Saved, but not published/)).toBeTruthy();
      expect(view.get().dirty).toBe(false);
      expect(view.get().error).toBe(null);
    });

    it("Save mine anyway runs the checks a save runs: a draft that is not ready is not sent (#1207 M-1)", async () => {
      const api = fakeApi();
      api.save.mockRejectedValueOnce(conflict());
      let ready = true;
      const view = await open({
        editor,
        initial: record("a"),
        api,
        options: { ready: () => ready },
      });
      await view.type("b");
      await view.run(() => view.get().save());
      ready = false;
      await click(
        byRole(
          "button",
          "Save mine anyway",
          byRole("alert", /Someone else saved this meanwhile/),
        ),
      );
      await settle();
      expect(api.current).not.toHaveBeenCalled();
      expect(api.save).toHaveBeenCalledTimes(1);
      expect(
        byRole("alert", /Someone else saved this meanwhile/).textContent,
      ).toContain("Not saved: fix what is marked first.");
    });

    it("a source that went missing (a referenced record) is an ordinary failure of Save mine anyway, not 'deleted' (#1207 N-1)", async () => {
      const api = fakeApi();
      api.save.mockRejectedValueOnce(conflict());
      api.save.mockRejectedValueOnce(
        new ApiError(404, "data_source_not_found"),
      );
      const view = await open({ editor, initial: record("a"), api });
      await view.type("b");
      await view.run(() => view.get().save());
      const choice = () => byRole("alert", /Someone else saved this meanwhile/);
      await click(byRole("button", "Save mine anyway", choice()));
      await settle();
      expect(queryByRole("alert", /deleted/)).toBeNull();
      expect(byRole("button", "Save mine anyway", choice())).toBeTruthy();
    });

    it("retries a failed publish with Publish (#1213)", async () => {
      const api = fakeApi();
      api.publish.mockRejectedValueOnce(new ApiError(503, "unavailable"));
      const view = await open({ editor, initial: record("a"), api });
      await view.type("b");
      const done = await view.start(() => view.get().publish());
      await answer("Publish");
      await done();
      expect(view.get().error).toBe(
        "This operation could not finish. Try again.",
      );
      expect(view.get().busy).toBe(null);
      // Saved by the first attempt: the retry publishes that version.
      const retried = await view.start(() => view.get().publish());
      expect(view.get().error).toBe(null);
      await answer("Publish");
      await retried();
      expect(api.save).toHaveBeenCalledTimes(1);
      expect(api.publish).toHaveBeenCalledTimes(2);
      expect(view.get().record).toMatchObject({ publishedVersion: 2 });
      expect(view.get().notice).toMatch(/^Published\./);
    });

    it("hands a failed save to the editor when it places the error itself", async () => {
      const api = fakeApi();
      const failure = new ApiError(400, "data_invalid_graph");
      api.save.mockRejectedValueOnce(failure);
      const onPersistError = vi.fn();
      const view = await open({
        editor,
        initial: record("a"),
        api,
        options: { onPersistError },
      });
      await view.type("b");
      await view.run(() => view.get().save());
      expect(onPersistError).toHaveBeenCalledWith(failure);
      expect(view.get().error).toBe(null);
    });

    it("restores a version: saved as returned, the editor reset, then checked, with a notice", async () => {
      const order: string[] = [];
      const view = await open({
        editor,
        initial: record("a", { version: 3, publishedVersion: 2 }),
        options: {
          onStart: (action) => order.push(`start ${action}`),
          onRestored: (next) => order.push(`restored ${next.text}`),
          afterRestore: (next) => order.push(`after ${next.text}`),
        },
      });
      await view.run(() => view.get().restore(1));
      expect(view.api.restore).toHaveBeenCalledWith(
        expect.objectContaining({ version: 3 }),
        1,
      );
      expect(order).toEqual(["start history", "restored v1", "after v1"]);
      expect(view.get().record).toMatchObject({ text: "v1", version: 4 });
      expect(view.onSaved).toHaveBeenLastCalledWith(
        expect.objectContaining({ version: 4 }),
      );
      // The editor shows the restored record (onRestored): nothing unsaved.
      await view.type("v1");
      expect(view.get().dirty).toBe(false);
      expect(view.get().notice).toMatch(/^Published definition restored/);
    });

    it("restoring the live release clears unpublished changes", async () => {
      const view = await open({
        editor,
        initial: record("a", {
          version: 3,
          publishedVersion: 2,
          hasUnpublishedChanges: true,
        }),
      });
      await view.run(() => view.get().restore(2));
      await view.type("v2");
      expect(view.get().unpublishedChanges).toBe(false);
    });

    it("adopts the latest inputs with a notice of its own", async () => {
      const view = await open({
        editor,
        initial: record("a", { version: 3, publishedVersion: 2 }),
      });
      await view.run(() => view.get().restore());
      expect(view.api.adoptLatestInputs).toHaveBeenCalledTimes(1);
      expect(view.get().record).toMatchObject({ version: 4 });
      expect(view.get().notice).not.toBe(null);
      expect(view.get().notice).not.toMatch(/restored/);
    });

    it("shows a failed restore as the error banner and checks nothing", async () => {
      const api = fakeApi();
      api.restore.mockRejectedValueOnce(new ApiError(500, "request_failed"));
      const afterRestore = vi.fn();
      const view = await open({
        editor,
        initial: record("a", { version: 3, publishedVersion: 2 }),
        api,
        options: { afterRestore },
      });
      await view.run(() => view.get().restore(1));
      expect(view.get().error).not.toBe(null);
      expect(queryByRole("alert", /Someone else saved/)).toBeNull();
      expect(afterRestore).not.toHaveBeenCalled();
      expect(view.get().record).toMatchObject({ version: 3 });
      expect(view.get().busy).toBe(null);
    });

    it("a restore that meets someone else's save (409) opens the choice; Save mine anyway restores over theirs", async () => {
      const api = fakeApi();
      api.restore.mockRejectedValueOnce(conflict());
      const afterRestore = vi.fn();
      const view = await open({
        editor,
        initial: record("a", { version: 3, publishedVersion: 2 }),
        api,
        options: { afterRestore },
      });
      await view.run(() => view.get().restore(1));
      expect(view.get().error).toBe(null);
      expect(afterRestore).not.toHaveBeenCalled();
      const banner = byRole("alert", /Someone else saved this meanwhile/);
      await click(byRole("button", "Save mine anyway", banner));
      await settle();
      expect(api.current).toHaveBeenCalledTimes(1);
      expect(api.restore).toHaveBeenLastCalledWith(
        expect.objectContaining({ version: 5 }),
        1,
      );
      expect(view.get().record).toMatchObject({ text: "v1", version: 6 });
      expect(afterRestore).toHaveBeenCalledOnce();
      expect(view.get().notice).toMatch(/^Published definition restored/);
      expect(queryByRole("alert", /Someone else saved/)).toBeNull();
    });

    it("a restore met a 409, then the draft was edited: Save mine anyway saves the edited draft, it never replays the restore over it", async () => {
      const api = fakeApi();
      api.restore.mockRejectedValueOnce(conflict());
      const view = await open({
        editor,
        initial: record("a", { version: 3, publishedVersion: 2 }),
        api,
      });
      await view.run(() => view.get().restore(1));
      await view.type("typed after the conflict");
      const banner = byRole("alert", /Someone else saved this meanwhile/);
      await click(byRole("button", "Save mine anyway", banner));
      await settle();
      expect(api.restore).toHaveBeenCalledTimes(1);
      expect(api.save).toHaveBeenLastCalledWith(
        expect.objectContaining({ version: 5 }),
        "typed after the conflict",
      );
      expect(view.get().record).toMatchObject({
        text: "typed after the conflict",
      });
    });

    it("Use latest inputs met a 409, then the draft was edited: Save mine anyway adopts the latest inputs with the edit", async () => {
      const api = fakeApi();
      api.adoptLatestInputs.mockRejectedValueOnce(conflict());
      const view = await open({
        editor,
        initial: record("a", { version: 3, publishedVersion: 2 }),
        api,
      });
      await view.run(() => view.get().restore());
      await view.type("typed after the conflict");
      const banner = byRole("alert", /Someone else saved this meanwhile/);
      await click(byRole("button", "Save mine anyway", banner));
      await settle();
      expect(api.adoptLatestInputs).toHaveBeenLastCalledWith(
        expect.objectContaining({ version: 5 }),
        "typed after the conflict",
      );
      expect(api.save).not.toHaveBeenCalled();
      expect(view.get().record).toMatchObject({
        text: "typed after the conflict",
        version: 6,
      });
    });

    it("Use latest inputs that meets someone else's save (409) opens the choice; Save mine anyway adopts them over theirs", async () => {
      const api = fakeApi();
      api.adoptLatestInputs.mockRejectedValueOnce(conflict());
      const view = await open({
        editor,
        initial: record("a", { version: 3, publishedVersion: 2 }),
        api,
      });
      await view.run(() => view.get().restore());
      expect(view.get().error).toBe(null);
      const banner = byRole("alert", /Someone else saved this meanwhile/);
      await click(byRole("button", "Save mine anyway", banner));
      await settle();
      expect(api.adoptLatestInputs).toHaveBeenLastCalledWith(
        expect.objectContaining({ version: 5 }),
        "a",
      );
      expect(api.save).not.toHaveBeenCalled();
      expect(view.get().record).toMatchObject({ version: 6 });
      expect(queryByRole("alert", /Someone else saved/)).toBeNull();
    });

    it("never restores without a saved draft", async () => {
      const view = await open({ editor, initial: null });
      await view.run(() => view.get().restore(1));
      expect(view.api.restore).not.toHaveBeenCalled();
      expect(queryByRole("dialog")).toBe(null);
    });
  },
);
