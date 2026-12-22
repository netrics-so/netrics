"use client";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";

import { useT } from "@/lib/i18n/client";
import { useSignOut } from "@/lib/use-sign-out";

import { CardBanner, useCardBanner } from "./card-banner";

/*
 * The Session card (spec "Account"): "Sign out" through useSignOut, which
 * asks first while the page has unsaved work (a typed password), ends the
 * session's notices and goes to sign-in without `next`. A failed attempt
 * is the card's error line (card-banner.tsx), which takes the focus; the
 * button can be pressed again.
 */
export function SessionCard() {
  const t = useT("account");
  const { pending, signOut } = useSignOut();
  const banner = useCardBanner("session");

  async function onSignOut() {
    banner.clear();
    if ((await signOut()) === "failed") banner.show(t("signOutFailed"));
  }

  return (
    <Card title={t("session")} description={t("sessionDescription")}>
      <div className="flex min-w-0 flex-col gap-4">
        <CardBanner banner={banner} data-testid="sign-out-error" />
        <Actions>
          <Button
            variant="secondary"
            icon="sign-out"
            loading={pending}
            onClick={() => void onSignOut()}
          >
            {pending ? t("signingOut") : t("signOut")}
          </Button>
        </Actions>
      </div>
    </Card>
  );
}
