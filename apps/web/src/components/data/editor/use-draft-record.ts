"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { dataErrorKey, hasUnpublishedChanges } from "@/lib/data-editing";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import {
  publishAfterConfirmation,
  usePublishImpact,
  type ImpactCheck,
} from "@/components/page/publish-impact";
import {
  isVersionConflict,
  kept,
  SAVED,
  useSaveConflict,
  type SaveConflictOptions,
} from "@/components/save-conflict/use-save-conflict";

/**
 * A saved draft as the server returns it (a preparation, a model, later
 * the Studio's dashboard): an id, the version a save or publish must name
 * (a stale one is refused as a conflict), and its release state.
 */
export interface DraftRecord {
  id: string;
  version: number;
  /** The live release; null while never published. */
  publishedVersion: number | null;
  /** The server's word: the draft differs from the release by content. */
  hasUnpublishedChanges: boolean;
  /** The server's word: its inputs differ from the release's. */
  inputsDiffer: boolean;
}

/** What runs: one thing at a time; a running action shows on its button. */
export type EditorBusy = "preview" | "save" | "publish" | "history";

/** The action that starts (`onStart`). */
export type DraftAction = "save" | "publish" | "history";

/**
 * How a draft reaches the server; each editor passes its own API calls.
 * Every call that sends the name gets it from the hook, trimmed and never
 * empty (#1240): an editor sends that `name`, never its own state.
 */
export interface DraftApi<R extends DraftRecord> {
  /**
   * Saves what is shown, named `name`: a new draft when `record` is null,
   * else a new version of `record` (naming `record.version`).
   */
  save(record: R | null, name: string): Promise<R>;
  /** What a publish of the saved draft would change, for the question. */
  impact(record: R): Promise<ImpactCheck>;
  /** Publishes the saved draft at `record.version`. */
  publish(record: R): Promise<R>;
  /**
   * Makes a published version the draft again. Sends no name: the server
   * keeps the stored one, which a save sent trimmed.
   */
  restore(record: R, version: number): Promise<R>;
  /** Saves what is shown, named `name`, with the latest published inputs. */
  adoptLatestInputs(record: R, name: string): Promise<R>;
  /**
   * The saved draft as the server has it now (someone else may have
   * saved since): what a save conflict loads, and the version "Save mine
   * anyway" names (#1207).
   */
  current(record: R): Promise<R>;
}

/**
 * The state machine both draft editors share (preparation, model):
 * the saved record, what is unsaved, save, publish (save first, then ask
 * with the impact, then publish), restore, and the one notice and one
 * error they show. Everything an editor shows or edits is a signature
 * string here (`canonicalJson` of it); the hook never reads the editor's
 * own data, except its name, whose rules both editors share.
 *
 * Unsaved (`dirty`) means "differs from what the editor was opened
 * with", then from what was last saved or restored: a new draft opened
 * with something already in it (a preparation opened from a table's
 * "Prepare", with its source) is not unsaved until the reader changes
 * something (#1240).
 */
export interface DraftRecordOptions<R extends DraftRecord> {
  /** The draft the editor opened with; null for a new one. */
  initial: R | null;
  /**
   * The name as typed. It is sent trimmed on every path that sends it
   * (save, publish, the latest inputs); one that is empty once trimmed is
   * refused, nothing sent, with `nameBlocked` as the reason (#1240).
   */
  name: string;
  /** The draft's name as shown (the default name while it is empty). */
  title: string;
  /**
   * What is shown now (name and definition). What is saved starts as the
   * first render's value; "dirty" means the two differ.
   */
  signature: string;
  /** The saved signature of a record a restore returned. */
  signatureOf: (record: R) => string;
  /**
   * The release's part of the definition (without the name), shown now
   * and of a record: undoing back to the published one clears
   * "Unpublished changes".
   */
  release: { current: string; of: (record: R) => string };
  /** The inputs the definition reads, shown now and of a record. */
  inputs: { current: string; of: (record: R) => string };
  /** What runs as the editor mounts (a preparation's first check). */
  initialBusy?: EditorBusy | null;
  /**
   * Whether a save (`publish` false) or a publish may start now: the
   * input versions are there, the definition is complete. Nothing is sent
   * and nothing changes when it says no.
   */
  ready?: (publish: boolean) => boolean;
  /**
   * Publish saves a clean draft again first (a model whose draft is the
   * release: "Publish updated inputs"). Without it a clean draft is
   * published as it is saved.
   */
  saveAgainBeforePublish?: (record: R) => boolean;
  /** An action starts: clear what the editor shows of its own. */
  onStart?: (action: DraftAction) => void;
  /** A save returned `record`, before the host hears of it. */
  afterSave?: (record: R) => void;
  /** A restore returned `record`: reset the editor's own state to it. */
  onRestored?: (record: R) => void;
  /** After a restore, once nothing runs (a preparation checks it again). */
  afterRestore?: (record: R) => void;
  /**
   * A save or publish failed otherwise than by a conflict. By default its
   * text is the one error banner; an editor can place it elsewhere (a
   * preparation marks the step that failed). The draft stays as typed and
   * unsaved, and Save and Publish stay enabled: each retries. A conflict
   * (someone else saved first) opens the save conflict choice instead
   * (`conflict`, useSaveConflict, #1207).
   */
  onPersistError?: (failure: unknown) => void;
  api: DraftApi<R>;
  /**
   * Save conflict (#1207): which failures mean this draft's record is
   * gone (`codeIs` its own not-found code), and the editor's way out.
   */
  conflict: Pick<SaveConflictOptions, "isGone" | "leave">;
  /** The host: what was saved, published or restored. */
  onSaved: (record: R) => void;
}

/**
 * Tells the host's leave guard whether anything would be lost: unsaved
 * changes (useDraftRecord's `dirty`) or input the editor holds outside
 * the draft (an open step form, a flyout's unapplied input). Back, reload
 * and links then ask once.
 */
export function useUnsavedReport(
  unsaved: boolean,
  onDirty: (dirty: boolean) => void,
) {
  useEffect(() => {
    onDirty(unsaved);
    return () => onDirty(false);
  }, [unsaved, onDirty]);
}

/** The draft's state and actions (see DraftRecordOptions). */
export function useDraftRecord<R extends DraftRecord>(
  options: DraftRecordOptions<R>,
) {
  const { initial, signature, release, inputs, api, onSaved } = options;
  // The name every request sends (#1240).
  const name = options.name.trim();
  const t = useT("data");
  const conflictT = useT("saveConflict");
  // A failed request's text, as every data editor shows it.
  const errorText = (failure: unknown) => t(`errors.${dataErrorKey(failure)}`);
  const [record, setRecord] = useState(initial);
  const [savedSignature, setSavedSignature] = useState(signature);
  const [busy, setBusy] = useState<EditorBusy | null>(
    options.initialBusy ?? null,
  );
  const [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null);
  const confirmation = usePublishImpact(options.title);
  // What is shown differs from what the editor was opened with, saved or
  // restored: an untouched new draft is not unsaved (#1240).
  const dirty = signature !== savedSignature;
  // Why nothing that sends the name can run: it is empty once trimmed.
  const nameBlocked = name ? undefined : t("nameFirst");
  // The published definition, when known: undoing back to it clears the
  // "Unpublished changes" mark (the server reports differing inputs
  // separately). The name is not part of a release.
  const [publishedRelease, setPublishedRelease] = useState(() =>
    // The server says whether a saved draft equals the release (#697).
    initial?.publishedVersion &&
    (initial.publishedVersion === initial.version ||
      initial.hasUnpublishedChanges === false)
      ? release.of(initial)
      : undefined,
  );
  // The saved draft's definition, in the published one's form.
  const savedRelease = useMemo(
    () => (record ? release.of(record) : undefined),
    // `release.of` is the editor's pure serialiser: the record decides.
    [record],
  );
  const unpublishedChanges = hasUnpublishedChanges({
    version: record?.version,
    publishedVersion: record?.publishedVersion,
    savedDiffers: record?.hasUnpublishedChanges,
    inputsDiffer: record?.inputsDiffer,
    saved: savedRelease,
    savedSources: record ? inputs.of(record) : undefined,
    currentSources: inputs.current,
    published: publishedRelease,
    current: release.current,
    dirty,
  });
  // The result of save, publish and restore is a notice.
  const notify = useNotify();
  useEffect(() => {
    if (notice) notify({ kind: "success", title: notice });
  }, [notice, notify]);
  // A save or publish under way: a second click (before the busy state
  // renders the buttons disabled) sends nothing.
  const persisting = useRef(false);
  /** Saves the draft, or saves and publishes it (after its impact check). */
  async function persist(publish: boolean) {
    if (persisting.current) return;
    // Whether the draft as shown is saved: a publish refused after its
    // save says so (the conflict's Banner, #1207).
    let savedStep = false;
    let started = false;
    try {
      // While the conflict's choice is open, only its Banner overwrites.
      const outcome = await conflict.guard(
        async () => {
          if (!name) return;
          if (options.ready && !options.ready(publish)) return;
          started = true;
          persisting.current = true;
          const action = publish ? "publish" : "save";
          setBusy(action);
          setError(null);
          setNotice(null);
          options.onStart?.(action);
          let saved = false;
          const save = async () => {
            const result =
              record &&
              !dirty &&
              !(publish && options.saveAgainBeforePublish?.(record))
                ? record
                : await api.save(record, name);
            saved = result !== record;
            savedStep = true;
            setRecord(result);
            setSavedSignature(signature);
            options.afterSave?.(result);
            onSaved(result);
            return result;
          };
          if (!publish) {
            await save();
            setNotice(t("saved"));
            return;
          }
          const outcome = await publishAfterConfirmation({
            save,
            // Every publish asks (#632): what reads the draft, or that
            // nothing does yet.
            confirm: (draft) => confirmation.ask(() => api.impact(draft)),
            publish: async (draft) => {
              const published = await api.publish(draft);
              setRecord(published);
              setPublishedRelease(release.of(published));
              onSaved(published);
            },
          });
          if (outcome === "published") setNotice(t("publishedNotice"));
          else if (saved) setNotice(t("saved"));
        },
        { savedFirst: () => publish && savedStep },
      );
      // The choice is about this save: Save mine anyway saves.
      if (outcome.status === "conflict") conflictedRestore.current = null;
    } catch (failure) {
      if (options.onPersistError) options.onPersistError(failure);
      else setError(errorText(failure));
    } finally {
      if (started) {
        persisting.current = false;
        setBusy(null);
      }
    }
  }
  /**
   * Puts a record the server returned (restored, or theirs after a
   * conflict) in the editor as saved: the editor resets its own state.
   */
  function take(next: R, published: boolean) {
    setRecord(next);
    if (published) setPublishedRelease(release.of(next));
    setSavedSignature(options.signatureOf(next));
    options.onRestored?.(next);
    onSaved(next);
  }
  /**
   * The restore (a version, or with `version` undefined the latest
   * inputs) that met someone else's save: Save mine anyway runs it again
   * on their version. Null: the choice is about a save.
   */
  const conflictedRestore = useRef<{
    version: number | undefined;
    /** The draft as shown when the restore met the conflict. */
    signature: string;
  } | null>(null);
  // Someone else saved first (#1207): the draft stays; the reader loads
  // theirs or saves the draft over it, naming the version there now.
  // The editor is mounted per draft (the host keys it), so the record's
  // id is the draft's identity.
  const conflict = useSaveConflict({
    key: record?.id ?? "new",
    errorText,
    ...options.conflict,
    overwrite: async (signal) => {
      if (!record) return kept();
      // A draft edited since restoring a version met the conflict is the
      // reader's own now: Save mine anyway saves it, never the version
      // over it. "Use latest inputs" saves the draft as shown, edits
      // included, so it is run again as it is.
      if (
        conflictedRestore.current &&
        conflictedRestore.current.version !== undefined &&
        conflictedRestore.current.signature !== signature
      )
        conflictedRestore.current = null;
      if (conflictedRestore.current) return restoreOverTheirs(signal);
      // The checks a normal save runs (M-1): nothing unsendable is sent.
      if (!name) return kept(nameBlocked);
      if (options.ready && !options.ready(false))
        return kept(conflictT("fixFirst"));
      persisting.current = true;
      setBusy("save");
      setError(null);
      setNotice(null);
      options.onStart?.("save");
      try {
        const current = await api.current(record);
        if (signal.aborted) return kept();
        const result = await api.save(current, name);
        if (signal.aborted) return kept();
        setRecord(result);
        setSavedSignature(signature);
        options.afterSave?.(result);
        onSaved(result);
        setNotice(t("saved"));
        return SAVED;
      } catch (failure) {
        // A refusal the editor marks itself (a preparation's step): there,
        // and the choice stays saying the draft is not saved.
        if (
          options.onPersistError &&
          !isVersionConflict(failure) &&
          !options.conflict.isGone(failure)
        ) {
          options.onPersistError(failure);
          return kept(conflictT("fixFirst"));
        }
        throw failure;
      } finally {
        persisting.current = false;
        setBusy(null);
      }
    },
    load: async (signal) => {
      if (!record) return;
      conflictedRestore.current = null;
      setBusy("history");
      setError(null);
      setNotice(null);
      options.onStart?.("history");
      let theirs: R;
      try {
        theirs = await api.current(record);
        if (signal.aborted) return;
        // Their release, when the server says the draft is it.
        setPublishedRelease(
          theirs.publishedVersion &&
            (theirs.publishedVersion === theirs.version ||
              theirs.hasUnpublishedChanges === false)
            ? release.of(theirs)
            : undefined,
        );
        take(theirs, false);
      } finally {
        setBusy(null);
      }
      options.afterRestore?.(theirs);
      setNotice(conflictT("loaded"));
    },
  });
  /** The restore's own request: a published version, or the latest inputs. */
  const sendRestore = (on: R, version: number | undefined) =>
    version === undefined
      ? api.adoptLatestInputs(on, name)
      : api.restore(on, version);
  /** A restore returned `next`: in the editor as saved, checked, told. */
  function restored(next: R, version: number | undefined, on: R) {
    // Restoring the live release shows the published definition.
    take(next, version !== undefined && version === on.publishedVersion);
  }
  function afterRestored(next: R, version: number | undefined) {
    options.afterRestore?.(next);
    // After afterRestore, which may clear notices as it starts a check.
    setNotice(
      t(version === undefined ? "latestInputsNotice" : "restoredNotice"),
    );
  }
  /**
   * Save mine anyway after a restore met someone else's save: the same
   * restore on the version the server has now.
   */
  async function restoreOverTheirs(signal: AbortSignal) {
    const { version } = conflictedRestore.current!;
    if (!record) return kept();
    if (version === undefined && !name) return kept(nameBlocked);
    setBusy("history");
    setError(null);
    setNotice(null);
    options.onStart?.("history");
    let next: R;
    try {
      const current = await api.current(record);
      if (signal.aborted) return kept();
      next = await sendRestore(current, version);
      if (signal.aborted) return kept();
      restored(next, version, current);
    } finally {
      setBusy(null);
    }
    conflictedRestore.current = null;
    afterRestored(next, version);
    return SAVED;
  }
  /**
   * Restores a published `version` as the draft, or, without one, saves
   * the shown draft with the latest published inputs. Someone else's save
   * first (409) opens the save conflict choice, as a save's does.
   */
  async function restore(version?: number) {
    if (!record) return;
    // The latest inputs are saved with the name as shown: never empty.
    if (version === undefined && !name) return;
    setBusy("history");
    setError(null);
    setNotice(null);
    options.onStart?.("history");
    let done: R | null = null;
    try {
      const outcome = await conflict.guard(() => sendRestore(record, version));
      if (outcome.status === "conflict")
        conflictedRestore.current = { version, signature };
      if (outcome.status === "done") {
        restored(outcome.value, version, record);
        done = outcome.value;
      }
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(null);
    }
    if (done) afterRestored(done, version);
  }
  return {
    record,
    busy,
    setBusy,
    error,
    setError,
    notice,
    setNotice,
    dirty,
    /** Saved and unchanged: a save would send nothing new. */
    nothingToSave: record !== null && !dirty,
    nameBlocked,
    unpublishedChanges,
    confirmation,
    /** Someone else saved first: the choice's Banner (useSaveConflict). */
    conflict,
    save: () => persist(false),
    publish: () => persist(true),
    restore,
  };
}

export type DraftRecordController<R extends DraftRecord> = ReturnType<
  typeof useDraftRecord<R>
>;
