"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { signOut } from "./auth";

export interface SignOut {
  /** Signing out is running: the control says so and waits. */
  pending: boolean;
  /** The last attempt failed (network, server): the control says so. */
  failed: boolean;
  /** Signs out; false when it failed (`failed` is set too). */
  signOut(): Promise<boolean>;
}

/**
 * Signs out and goes to the sign-in page (the account menu, the Account
 * page). A failed attempt (the request or the answer) ends the pending
 * state and sets `failed`, so the control can say so and be tried again.
 */
export function useSignOut(): SignOut {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  return {
    pending,
    failed,
    async signOut() {
      setPending(true);
      setFailed(false);
      try {
        const result = (await signOut()) as { error?: unknown } | undefined;
        if (result?.error) throw result.error;
      } catch {
        setPending(false);
        setFailed(true);
        return false;
      }
      router.push("/login");
      router.refresh();
      return true;
    },
  };
}
