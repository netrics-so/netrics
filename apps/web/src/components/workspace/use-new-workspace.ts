"use client";

import { IDEMPOTENCY_KEY_REUSED } from "@netrics/contracts";
import { useRef, useState } from "react";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { ApiError, apiErrorMessage, createWorkspace } from "@/lib/api";
import { randomUuid } from "@/lib/uuid";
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
 * - one Idempotency-Key per form (#1363), made when the form mounts and
 *   sent with every request of it: a retry after an answer that never
 *   arrived, could not be read or came from a failing server (the
 *   network, the web app's proxy answering `502 api_unreachable`, a
 *   gateway's 5xx page) gets the workspace the first request made instead
 *   of a second one. A new form (a new opening of the flyout, the page
 *   loaded again) has a new key;
 * - a retry with another name or box under the key answers 422
 *   `idempotency_key_reused` when an earlier, unanswered request made a
 *   workspace: the values of those requests are sent again, the one the
 *   server recorded answers with its workspace, and the form goes on to it
 *   and says so (`adopted`). When none was made, the new values are made.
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
  // This form's key: every request of it sends the same one.
  const [key] = useState(randomUuid);
  // What requests whose outcome is not known sent, oldest first.
  const unsure = useRef<Array<{ name: string; demo: boolean }>>([]);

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
   * After 422 `idempotency_key_reused`: the workspace an unanswered
   * earlier request of this form made, asked for again with its values
   * (the server answers the one it recorded); null when none answers.
   */
  async function madeEarlier(): Promise<{
    workspaceId: string;
    adopted: string;
  } | null> {
    for (const earlier of unsure.current) {
      try {
        const { workspace } = await createWorkspace(
          earlier.name,
          earlier.demo,
          key,
        );
        return { workspaceId: workspace.id, adopted: earlier.name };
      } catch (cause) {
        if (!(
          cause instanceof ApiError && cause.code === IDEMPOTENCY_KEY_REUSED
        ))
          throw cause;
      }
    }
    return null;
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
      const { workspace } = await createWorkspace(trimmed, demo, key);
      // Pending on: the caller leaves for the new workspace.
      return { workspaceId: workspace.id };
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "email_not_confirmed") {
        busy.current = false;
        setPending(false);
        (options.onGate ?? (() => refreshRoute()))();
        return null;
      }
      if (cause instanceof ApiError && cause.code === IDEMPOTENCY_KEY_REUSED) {
        try {
          const made = await madeEarlier();
          if (made) return made;
        } catch (again) {
          return fail(again);
        }
      }
      if (outcomeUnknown(cause)) {
        const sent = unsure.current;
        if (!sent.some((s) => s.name === trimmed && s.demo === demo))
          unsure.current = [...sent, { name: trimmed, demo }];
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
