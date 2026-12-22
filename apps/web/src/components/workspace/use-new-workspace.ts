"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ApiError, apiErrorMessage, createWorkspace } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * The new workspace's form state and its one request, shared by `/`
 * (spec "Name your workspace") and the shell's New workspace flyout, so
 * the two cannot drift. The server decides (POST /v1/workspaces): a name
 * of 1 to 100 characters after trimming, the demo data as a bonus that
 * never fails the creation, 403 `email_not_confirmed` for an account that
 * must confirm its address first. Here:
 *
 * - the demo box starts ticked (owner decision 5) and is sent as
 *   `withDemo`; the name is sent trimmed;
 * - a name of spaces only or over 100 characters is the field's error
 *   and sends nothing;
 * - one request at a time: a second submit while one runs sends nothing,
 *   and after a success the form stays pending (the caller navigates);
 * - 403 `email_not_confirmed` (confirmed in no tab yet, or a stale form):
 *   `onGate` (default: a refresh, which shows the confirm step) and no
 *   error text;
 * - every other refusal (the session gone, too many requests, the server
 *   or the network failing) is `error`, worded for the person; the name
 *   and the box are kept.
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
  /** The new workspace's id, or null when nothing was created. */
  submit(): Promise<{ workspaceId: string } | null>;
};

export function useNewWorkspace(
  options: { onGate?: () => void } = {},
): NewWorkspace {
  const t = useT("workspace.newWorkspace");
  const locale = useLocale();
  const router = useRouter();
  const [name, setNameState] = useState("");
  const [demo, setDemo] = useState(true);
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  function failureText(cause: unknown): string {
    if (!(cause instanceof ApiError)) return t("unreachable");
    if (cause.status === 429) return t("tooMany");
    if (cause.status >= 500 || cause.code === "request_failed")
      return t("failed");
    return apiErrorMessage(cause, locale);
  }

  async function submit(): Promise<{ workspaceId: string } | null> {
    if (busy.current) return null;
    const trimmed = name.trim();
    if (trimmed === "") {
      setNameError(t("nameRequired"));
      return null;
    }
    if (trimmed.length > WORKSPACE_NAME_MAX) {
      setNameError(t("nameTooLong", { count: WORKSPACE_NAME_MAX }));
      return null;
    }
    busy.current = true;
    setPending(true);
    setNameError(null);
    setError(null);
    try {
      const { workspace } = await createWorkspace(trimmed, demo);
      // Pending on: the caller leaves for the new workspace.
      return { workspaceId: workspace.id };
    } catch (cause) {
      busy.current = false;
      setPending(false);
      if (cause instanceof ApiError && cause.code === "email_not_confirmed") {
        (options.onGate ?? (() => router.refresh()))();
        return null;
      }
      setError(failureText(cause));
      return null;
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
    submit,
  };
}
