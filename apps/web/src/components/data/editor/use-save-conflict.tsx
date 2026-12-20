"use client";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { useConfirmation } from "@/components/confirm-dialog";
import { useT } from "@/lib/i18n/client";

/**
 * Whether a failed save was refused because the record changed since the
 * editor loaded it: the server's 409 `version_conflict` (a preparation, a
 * model, a reference table, a theme, a goal).
 */
export function isVersionConflict(failure: unknown): boolean {
  return codeOf(failure) === "version_conflict";
}

/**
 * A test for `isGone`: the failure carries one of `codes`, the record's
 * OWN not-found answers (`goal_not_found`), never a referenced record's
 * (a metric, a project, a source), which is an ordinary failure.
 */
export function goneBy(...codes: string[]): (failure: unknown) => boolean {
  return (failure) => {
    const code = codeOf(failure);
    return code !== null && codes.includes(code);
  };
}

/** How "Save mine anyway" ended, when it did not throw. */
export type OverwriteResult =
  /** Saved over theirs: the choice closes. */
  | { status: "saved" }
  /**
   * Not sent, or sent for a draft no longer shown (`reason` empty): the
   * choice stays, saying `reason` when there is one.
   */
  | { status: "kept"; reason: string };

/** "Save mine anyway" saved. */
export const SAVED: OverwriteResult = { status: "saved" };
/** "Save mine anyway" did not save: the choice stays, saying `reason`. */
export const kept = (reason = ""): OverwriteResult => ({
  status: "kept",
  reason,
});

function codeOf(failure: unknown): string | null {
  return typeof failure === "object" &&
    failure !== null &&
    "code" in failure &&
    typeof (failure as { code: unknown }).code === "string"
    ? (failure as { code: string }).code
    : null;
}

export interface SaveConflictOptions {
  /**
   * What the choice belongs to: the record's id and the draft session
   * (an opening of a flyout, a page's mount). The choice is one draft's
   * of one record: when the key changes, it is gone, and an action still
   * running for the old key finds its `signal` aborted.
   */
  key: string;
  /**
   * "Save mine anyway": reads the version the server has now and saves the
   * draft as shown, naming it (never without one). Resolves `SAVED` once
   * saved (the choice closes), or `kept(reason)` when it did not send
   * (the draft cannot be saved as it is, or `signal` aborted): the choice
   * stays, with that reason. Rejects when the save fails: a conflict
   * again (someone saved in between) shows the choice again; the record
   * gone (`isGone`) says so; anything else shows `errorText` in the
   * Banner, the choice still usable. Results that arrive after `signal`
   * aborted must not be applied.
   */
  overwrite: (signal: AbortSignal) => Promise<OverwriteResult>;
  /**
   * "Load theirs", once the reader confirmed: reads the record as the
   * server has it now and puts it in the editor, clean. Results that
   * arrive after `signal` aborted must not be applied.
   */
  load: (signal: AbortSignal) => Promise<unknown>;
  /** A failure's text, for one of the two actions that failed otherwise. */
  errorText: (failure: unknown) => string;
  /** Which failures are a conflict; `isVersionConflict` by default. */
  isConflict?: (failure: unknown) => boolean;
  /**
   * Which failures mean THIS record no longer exists (`goneBy` its own
   * not-found codes). A referenced record's not-found is not one.
   */
  isGone: (failure: unknown) => boolean;
  /**
   * The editor's own way out, offered when the record is gone (its Back
   * or Close: it asks about the unsaved draft as always).
   */
  leave: { label: string; onLeave: () => void };
}

/** How a guarded save ended (anything else it throws, for the editor). */
export type GuardedSave<T> =
  | { status: "done"; value: T }
  /** The choice was open: it is shown again, nothing was sent. */
  | { status: "blocked" }
  /** Someone else saved first: the choice is shown. */
  | { status: "conflict" };

export interface SaveConflict {
  /** The choice is open: the last save met someone else's. */
  open: boolean;
  /** Which of the two actions runs. */
  pending: "overwrite" | "load" | null;
  /**
   * The editor's own save, guarded: while the choice is open it only shows
   * it again (focus, one more announcement) and sends nothing; a conflict
   * opens it; any other failure is thrown for the editor to show as it
   * shows errors. `savedFirst` says, when the conflict comes, whether the
   * draft was saved before it (a publish refused after its save): the
   * Banner then says the draft is saved and the publish did not go
   * through.
   */
  guard<T>(
    attempt: () => Promise<T>,
    options?: { savedFirst?: () => boolean },
  ): Promise<GuardedSave<T>>;
  /** Drops the choice (the draft it was about was discarded). */
  dismiss(): void;
  /** The Banner (and its question), or null while no choice is open. */
  banner: ReactNode;
}

type Mode = "conflict" | "published" | "gone";

/**
 * What every editor does when its save meets someone else's (#1207, the
 * owner's decision of 2026-12-15): the draft stays exactly as typed and
 * unsaved (the leave guard keeps asking), and a warning Banner says
 * someone else saved meanwhile, with two actions: "Load theirs" (asks
 * first: the draft is discarded) and "Save mine anyway" (overwrites
 * theirs, naming their version). No merging. The editor stays usable
 * under it; the Banner stays until one action completes. It is one
 * alert, and the focus moves to it each time it is shown.
 *
 * The contract, for an editor (stage 5's Studio editor too):
 * - Pass `key` (record id + draft session), `overwrite(signal)` (resolving
 *   `SAVED` or `kept(reason)`: a bare return does not compile),
 *   `load(signal)`, `errorText`, `isGone` (`goneBy` the record's own
 *   not-found codes), `leave` (the editor's own Back or Close), and
 *   `isConflict` when the server's code is not `version_conflict`.
 * - Run every save through `guard(() => send(...))`: never a save of its
 *   own around it, so the normal Save can never overwrite while the
 *   choice is open. A "blocked" or "conflict" result needs nothing more.
 * - Render `banner` as the editor's one Banner (first, before its other
 *   banners), and call `dismiss()` when the draft is discarded.
 *
 * The 409 answers name no one and no time, so the Banner says only that
 * someone saved. A record deleted meanwhile (an action finds it gone)
 * turns the Banner into that news, with only the editor's way out: the
 * draft stays on screen to copy until the reader leaves. After a publish
 * refused once its save went through ("Saved, but not published"), Load
 * theirs asks in its own words: their save replaced the saved draft.
 */
export function useSaveConflict(options: SaveConflictOptions): SaveConflict {
  const t = useT("data");
  const confirmation = useConfirmation();
  // Each showing has its own token: a new one mounts the Banner again,
  // so it is announced once more and takes the focus.
  const [shown, setShown] = useState<{ token: number; mode: Mode } | null>(
    null,
  );
  const [pending, setPending] = useState<"overwrite" | "load" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const running = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const element = useRef<HTMLDivElement>(null);

  // Another record or draft: the choice was this one's, it goes (in the
  // same render, so the new draft never shows it).
  const [ownKey, setOwnKey] = useState(options.key);
  if (ownKey !== options.key) {
    setOwnKey(options.key);
    setShown(null);
    setPending(null);
    setFailure(null);
  }
  // What still runs for the old key is aborted and let go, before the
  // browser paints the new draft (no gap after the commit).
  useLayoutEffect(
    () => () => {
      controller.current?.abort();
      controller.current = null;
      running.current = false;
    },
    [options.key],
  );

  const isConflict = (value: unknown) =>
    (latest.current.isConflict ?? isVersionConflict)(value);
  const show = (mode: Mode) =>
    setShown((current) => ({ token: (current?.token ?? 0) + 1, mode }));

  useEffect(() => {
    if (shown !== null) element.current?.focus();
  }, [shown]);

  async function run(
    kind: "overwrite" | "load",
    work: (signal: AbortSignal) => Promise<OverwriteResult>,
  ) {
    const own = new AbortController();
    controller.current = own;
    running.current = true;
    setPending(kind);
    setFailure(null);
    try {
      const result = await work(own.signal);
      if (own.signal.aborted) return;
      if (result.status === "kept") setFailure(result.reason || null);
      else setShown(null);
    } catch (cause) {
      if (own.signal.aborted) return;
      if (isConflict(cause)) show("conflict");
      else if (latest.current.isGone(cause)) show("gone");
      else setFailure(latest.current.errorText(cause));
    } finally {
      if (!own.signal.aborted) {
        running.current = false;
        setPending(null);
        controller.current = null;
      }
    }
  }

  function overwrite() {
    if (running.current) return;
    void run("overwrite", (signal) => latest.current.overwrite(signal));
  }

  async function load() {
    if (running.current) return;
    running.current = true;
    const key = latest.current.key;
    // After "Saved, but not published": their save replaced the saved
    // draft on the server; loading replaces what is shown too.
    const published = shown?.mode === "published";
    const confirmed = await confirmation.ask({
      title: t(
        published ? "saveConflict.loadSavedTitle" : "saveConflict.loadTitle",
      ),
      text: t(
        published ? "saveConflict.loadSavedText" : "saveConflict.loadText",
      ),
      confirm: t("saveConflict.loadConfirm"),
      cancel: t("saveConflict.loadCancel"),
      destructive: true,
    });
    if (key !== latest.current.key) return;
    running.current = false;
    if (confirmed)
      await run("load", async (signal) => {
        await latest.current.load(signal);
        return SAVED;
      });
  }

  async function guard<T>(
    attempt: () => Promise<T>,
    guardOptions: { savedFirst?: () => boolean } = {},
  ): Promise<GuardedSave<T>> {
    if (shown !== null) {
      // Gone stays gone; a choice is shown again.
      show(shown.mode);
      return { status: "blocked" };
    }
    try {
      return { status: "done", value: await attempt() };
    } catch (cause) {
      if (!isConflict(cause)) throw cause;
      setFailure(null);
      show(guardOptions.savedFirst?.() ? "published" : "conflict");
      return { status: "conflict" };
    }
  }

  const mode = shown?.mode;
  const banner =
    shown === null ? null : (
      <>
        <Banner
          key={shown.token}
          ref={element}
          tabIndex={-1}
          tone={mode === "gone" ? "error" : "warning"}
          role="alert"
          title={t(
            mode === "gone"
              ? "saveConflict.goneTitle"
              : mode === "published"
                ? "saveConflict.publishedTitle"
                : "saveConflict.title",
          )}
          action={
            mode === "gone" ? (
              <Button
                variant="secondary"
                size="small"
                icon="chevron-left"
                onClick={() => latest.current.leave.onLeave()}
              >
                {latest.current.leave.label}
              </Button>
            ) : (
              <>
                <Button
                  variant="secondary"
                  size="small"
                  loading={pending === "load"}
                  disabled={pending === "overwrite"}
                  onClick={() => void load()}
                >
                  {t("saveConflict.loadTheirs")}
                </Button>
                <Button
                  variant="secondary"
                  size="small"
                  loading={pending === "overwrite"}
                  disabled={pending === "load"}
                  onClick={overwrite}
                >
                  {t("saveConflict.saveMine")}
                </Button>
              </>
            )
          }
        >
          {[
            t(
              mode === "gone"
                ? "saveConflict.goneDescription"
                : mode === "published"
                  ? "saveConflict.publishedDescription"
                  : "saveConflict.description",
            ),
            mode === "gone" ? null : failure,
          ]
            .filter(Boolean)
            .join(" ")}
        </Banner>
        {confirmation.dialog}
      </>
    );

  return {
    open: shown !== null,
    pending,
    guard,
    dismiss() {
      controller.current?.abort();
      controller.current = null;
      running.current = false;
      setShown(null);
      setPending(null);
      setFailure(null);
    },
    banner,
  };
}
