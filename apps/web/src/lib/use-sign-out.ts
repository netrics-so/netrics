"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { signOut } from "./auth";
import { forgetDeletedWorkspace } from "./deleted-workspace";
import { loginHref } from "./entry-links";
import { confirmLeave } from "./leave-check";
import { endNoticeSession } from "./notify/notify-provider";

/** How signing out ended: done, failed, or not done because the page asked and the user stayed. */
export type SignOutOutcome = "signed-out" | "failed" | "stayed";

export interface SignOut {
  /** Signing out is running: the control says so and waits. */
  pending: boolean;
  /** The last attempt failed (network, server): the control says so. */
  failed: boolean;
  /**
   * Signs out (asking first on a page with unsaved changes); how it
   * ended. `stay`: the page stays and shows its signed-out state itself
   * (the invitation's "Sign out and continue"), no move to sign in.
   */
  signOut(options?: { stay?: boolean }): Promise<SignOutOutcome>;
}

/**
 * Signs out and goes to the sign-in page (the account menu, the Account
 * page, the command palette, the entry footer, the confirm page's
 * "Switch account"), or stays (`stay`: the invitation signs out in
 * place). The one sign-out of the web app. A page with unsaved changes
 * asks first (lib/leave-check), as for a link; "Stay" signs nothing out.
 * A failed attempt (the request or the answer) ends the pending state
 * and sets `failed`, so the control can say so (role="alert") and be
 * tried again.
 */
export function useSignOut(): SignOut {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  return {
    pending,
    failed,
    async signOut(options = {}) {
      if (!(await confirmLeave())) return "stayed";
      setPending(true);
      setFailed(false);
      try {
        const result = (await signOut()) as { error?: unknown } | undefined;
        if (result?.error) throw result.error;
      } catch {
        setPending(false);
        setFailed(true);
        return "failed";
      }
      // The session's notices go with it: none of them is shown or read
      // out on the signed-out page, and their late updates show nothing.
      // So does a deleted workspace's name kept for its notice.
      endNoticeSession();
      forgetDeletedWorkspace();
      if (options.stay) {
        setPending(false);
        return "signed-out";
      }
      router.push(loginHref());
      router.refresh();
      return "signed-out";
    },
  };
}
