"use client";

import { Button } from "@netrics/ui/components/button";
import { Verbatim } from "@netrics/ui/components/verbatim";

import { useT } from "@/lib/i18n/client";
import { useSignOut } from "@/lib/use-sign-out";

import { EntryMuted } from "./entry-muted";

/**
 * The entry footer's first line while someone is signed in ("Name your
 * workspace", "Confirm your address"): who it is, and Sign out, which
 * asks first on a page with unsaved work (useSignOut) and says so when it
 * failed.
 */
export function EntryAccount({ email }: { email: string }) {
  const t = useT("entryFrame");
  const { pending, failed, signOut } = useSignOut();
  return (
    <EntryMuted
      as="div"
      data-testid="entry-account"
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
    >
      <span className="min-w-0 break-words">
        {t.rich("signedInAs", {
          email: <Verbatim key="email">{email}</Verbatim>,
        })}
      </span>
      <Button
        variant="ghost"
        size="small"
        loading={pending}
        onClick={() => void signOut()}
      >
        {t("signOut")}
      </Button>
      {failed ? (
        <span role="alert" className="basis-full text-bad">
          {t("signOutFailed")}
        </span>
      ) : null}
    </EntryMuted>
  );
}
