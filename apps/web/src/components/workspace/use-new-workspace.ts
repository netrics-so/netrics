"use client";

import { useRef, useState } from "react";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import {
  ApiError,
  apiErrorMessage,
  createWorkspace,
  listWorkspacesInBrowser,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * The new workspace's form state and its one request, shared by `/`
 * (spec "Name your workspace") and the shell's New workspace flyout, so
 * the two cannot drift. The server decides (POST /v1/workspaces): a name
 * of 1 to 100 characters after trimming, the demo data as a bonus that
 * never fails the creation, 403 `email_not_confirmed` for an account that
 * must confirm its address first. Here, as useEntryForm does for the
 * other entry forms:
 *
 * - the demo box starts ticked (owner decision 5) and is sent as
 *   `withDemo`; the name is sent trimmed;
 * - a name of spaces only or over 100 characters is the field's error
 *   and sends nothing;
 * - one failure at a time: each submit clears the last one, and every
 *   failure told counts in `told`, so the view moves the focus to it
 *   also when the words are the same as before;
 * - one request at a time: a second submit while one runs sends nothing,
 *   and after a success the form stays pending (the caller navigates);
 * - 403 `email_not_confirmed` (confirmed in no tab yet, or a stale form):
 *   `onGate` (default: a refresh, which shows the confirm step) and no
 *   error text;
 * - a refusal the server answered (the session gone, too many requests,
 *   the server failing) is `error`, worded for the person; the name and
 *   the box are kept;
 * - an answer that never arrived, could not be read or came from a
 *   server that failed (the network, the web app's proxy answering
 *   `502 api_unreachable`, a gateway's 5xx page, an answer of another
 *   shape) may hide a workspace the server made. The person's workspaces
 *   are read before the first request; after such a failure, and before
 *   any retry, they are read again, and a new one they own with the name
 *   sent is taken as the result instead of making a second one. While
 *   that cannot be told, nothing is sent again. A retry with another
 *   name or box goes on to the workspace made first and says so
 *   (`adopted`); when none was made, it sends the new values.
 */

/** The name's limit (the contract's nameSchema). */
export const WORKSPACE_NAME_MAX = 100;

export type NewWorkspace = {
  name: string;
  setName(value: string): void;
  demo: boolean;
  setDemo(value: boolean): void;
  /** Something typed or the box changed: unsaved work. */
  dirty: boolean;
  pending: boolean;
  nameError: string | null;
  error: string | null;
  /** How many failures were told: the view focuses the newest. */
  told: number;
  /**
   * The new workspace's id, or null when nothing was created. `adopted`:
   * the name of a workspace an earlier, unanswered request made, gone on
   * to instead of the values sent now (they differed): the caller says so.
   */
  submit(): Promise<{ workspaceId: string; adopted?: string } | null>;
};

/**
 * A failure that leaves the outcome unknown: no answer, an unreadable
 * one, or a server error (5xx), which may come after the workspace was
 * stored (the proxy's `api_unreachable`, a gateway's page).
 */
function outcomeUnknown(cause: unknown): boolean {
  return !(cause instanceof ApiError) || cause.status >= 500;
}

/**
 * netrics could not be reached: fetch's own failure (the browser to the
 * web app), or the web app's proxy that could not reach the API.
 */
function offline(cause: unknown): boolean {
  return (
    cause instanceof TypeError ||
    (cause instanceof ApiError && cause.code === "api_unreachable")
  );
}

export function useNewWorkspace(
  options: { onGate?: () => void } = {},
): NewWorkspace {
  const t = useT("workspace.newWorkspace");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const [name, setNameState] = useState("");
  const [demo, setDemo] = useState(true);
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [told, setTold] = useState(0);
  const busy = useRef(false);
  // The person's workspaces before this form's first request.
  const known = useRef<ReadonlySet<string> | null>(null);
  // What a request whose outcome is not known yet sent.
  const unsure = useRef<{ name: string; demo: boolean } | null>(null);

  function tell(field: "name" | null, message: string) {
    if (field) setNameError(message);
    else setError(message);
    setTold((count) => count + 1);
  }

  function failureText(cause: unknown): string {
    if (offline(cause)) return t("unreachable");
    if (!(cause instanceof ApiError)) return t("failed");
    if (cause.status === 429) return t("tooMany");
    if (cause.status >= 500 || cause.code === "request_failed")
      return t("failed");
    return apiErrorMessage(cause, locale);
  }

  /**
   * After a request named `sent` whose outcome is unknown: the workspace
   * it made, if the server made one (one the person owns, not there
   * before, with that name: an invitation accepted elsewhere is never
   * taken for it); null when there is none. Throws when it cannot be
   * told.
   */
  async function madeMeanwhile(sent: string): Promise<string | null> {
    const { workspaces } = await listWorkspacesInBrowser();
    const before = known.current ?? new Set<string>();
    return (
      workspaces.find(
        (w) => !before.has(w.id) && w.role === "owner" && w.name === sent,
      )?.id ?? null
    );
  }

  async function submit(): Promise<{
    workspaceId: string;
    adopted?: string;
  } | null> {
    if (busy.current) return null;
    // A new submit: the last failure goes, whatever comes next.
    setError(null);
    setNameError(null);
    const trimmed = name.trim();
    if (trimmed === "") {
      tell("name", t("nameRequired"));
      return null;
    }
    if (trimmed.length > WORKSPACE_NAME_MAX) {
      tell("name", t("nameTooLong", { count: WORKSPACE_NAME_MAX }));
      return null;
    }
    busy.current = true;
    setPending(true);
    const fail = (cause: unknown) => {
      busy.current = false;
      setPending(false);
      tell(null, failureText(cause));
      return null;
    };
    try {
      // Before the first request: what exists already.
      if (known.current === null) {
        const { workspaces } = await listWorkspacesInBrowser();
        known.current = new Set(workspaces.map((w) => w.id));
      }
      // An earlier request may have made it: never a second one.
      const earlier = unsure.current;
      if (earlier !== null) {
        const made = await madeMeanwhile(earlier.name);
        if (made) {
          const changed = earlier.name !== trimmed || earlier.demo !== demo;
          return changed
            ? { workspaceId: made, adopted: earlier.name }
            : { workspaceId: made };
        }
        unsure.current = null;
      }
    } catch (cause) {
      return fail(cause);
    }
    try {
      const { workspace } = await createWorkspace(trimmed, demo);
      // Pending on: the caller leaves for the new workspace.
      return { workspaceId: workspace.id };
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "email_not_confirmed") {
        busy.current = false;
        setPending(false);
        (options.onGate ?? (() => refreshRoute()))();
        return null;
      }
      if (outcomeUnknown(cause)) {
        unsure.current = { name: trimmed, demo };
        try {
          const made = await madeMeanwhile(trimmed);
          if (made) return { workspaceId: made };
          unsure.current = null;
        } catch {
          // Not known: the next submit asks again before it sends.
        }
      }
      return fail(cause);
    }
  }

  return {
    name,
    setName(value) {
      setNameState(value);
      setNameError(null);
    },
    demo,
    setDemo,
    dirty: name.trim() !== "" || !demo,
    pending,
    nameError,
    error,
    told,
    submit,
  };
}
