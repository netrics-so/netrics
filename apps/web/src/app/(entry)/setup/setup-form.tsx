"use client";

import { signUp } from "@/lib/auth";

import { SetupBlock, type SetupSender } from "./setup-block";

// Must match SETUP_TOKEN_HEADER in apps/server/src/setup.ts.
const SETUP_TOKEN_HEADER = "x-netrics-setup-token";

/**
 * The first setup's request: a sign-up whose only extra is the setup
 * token, in the `x-netrics-setup-token` header (never in the body, and
 * no terms header: the server exempts the account the token was used up
 * for).
 */
export const sendSetup: SetupSender = async ({
  name,
  email,
  password,
  token,
}) => {
  const result = await signUp.email(
    { name, email, password },
    { headers: { [SETUP_TOKEN_HEADER]: token } },
  );
  return { error: result.error ?? null };
};

/** The first setup's form as `/setup` renders it, wired to the API. */
export function SetupForm({ initialToken }: { initialToken: string }) {
  return <SetupBlock initialToken={initialToken} send={sendSetup} />;
}
