"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
  return (
    typeof failure === "object" &&
    failure !== null &&
    "code" in failure &&
    (failure as { code: unknown }).code === "version_conflict"
  );
}

export interface SaveConflictOptions {
  /**
   * "Save mine anyway": reads the version the server has now and saves
   * the draft as shown, naming that version (never without one). Rejects
   * when the save fails: a conflict again (someone saved in between)
   * shows the choice again, any other failure shows in the Banner.
   * Resolving `false` means it did not run (the editor said why): the
   * choice stays.
   */
  overwrite: () => Promise<unknown>;
  /**
   * "Load theirs", once the reader confirmed: reads the record as the
   * server has it now and puts it in the editor, clean.
   */
  load: () => Promise<unknown>;
  /** A failure's text, for one of the two actions that failed otherwise. */
  errorText: (failure: unknown) => string;
  /** Which failures are a conflict; `isVersionConflict` by default. */
  isConflict?: (failure: unknown) => boolean;
}

export interface SaveConflict {
  /** The choice is open: the last save met someone else's. */
  open: boolean;
  /** Which of the two actions runs. */
  pending: "overwrite" | "load" | null;
  /**
   * A save failed: true when it was a conflict (the choice is shown, the
   * caller shows nothing else), false for any other failure.
   */
  report: (failure: unknown) => boolean;
  /**
   * The editor's own Save calls this first: while the choice is open it
   * shows it again (focus, one more announcement) and answers true, and
   * the save sends nothing. Only the Banner's action overwrites.
   */
  intercept: () => boolean;
  /** The Banner (and its question), or null while no choice is open. */
  banner: ReactNode;
}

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
 * The 409 answers name no one and no time, so the Banner says only that
 * someone saved.
 */
export function useSaveConflict(options: SaveConflictOptions): SaveConflict {
  const t = useT("data");
  const confirmation = useConfirmation();
  // Each showing has its own token: a new one mounts the Banner again,
  // so it is announced once more and takes the focus.
  const [shown, setShown] = useState<number | null>(null);
  const [pending, setPending] = useState<"overwrite" | "load" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const running = useRef(false);
  const latest = useRef(options);
  latest.current = options;
  const element = useRef<HTMLDivElement>(null);
  const isConflict = (value: unknown) =>
    (latest.current.isConflict ?? isVersionConflict)(value);
  const show = () => setShown((token) => (token ?? 0) + 1);

  useEffect(() => {
    if (shown !== null) element.current?.focus();
  }, [shown]);

  async function run(kind: "overwrite" | "load", work: () => Promise<unknown>) {
    running.current = true;
    setPending(kind);
    setFailure(null);
    try {
      if ((await work()) !== false) setShown(null);
    } catch (cause) {
      if (isConflict(cause)) show();
      else setFailure(latest.current.errorText(cause));
    } finally {
      running.current = false;
      setPending(null);
    }
  }

  function overwrite() {
    if (running.current) return;
    void run("overwrite", () => latest.current.overwrite());
  }

  async function load() {
    if (running.current) return;
    running.current = true;
    const confirmed = await confirmation.ask({
      title: t("saveConflict.loadTitle"),
      text: t("saveConflict.loadText"),
      confirm: t("saveConflict.loadConfirm"),
      cancel: t("saveConflict.loadCancel"),
      destructive: true,
    });
    running.current = false;
    if (confirmed) await run("load", () => latest.current.load());
  }

  const banner =
    shown === null ? null : (
      <>
        <Banner
          key={shown}
          ref={element}
          tabIndex={-1}
          tone="warning"
          role="alert"
          title={t("saveConflict.title")}
          action={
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
          }
        >
          {failure
            ? `${t("saveConflict.description")} ${failure}`
            : t("saveConflict.description")}
        </Banner>
        {confirmation.dialog}
      </>
    );

  return {
    open: shown !== null,
    pending,
    report(value) {
      if (!isConflict(value)) return false;
      setFailure(null);
      show();
      return true;
    },
    intercept() {
      if (shown === null) return false;
      show();
      return true;
    },
    banner,
  };
}
