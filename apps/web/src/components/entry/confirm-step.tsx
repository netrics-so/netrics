"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@netrics/ui/components/button";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";

import { useT } from "@/lib/i18n/client";

import { EntryBanner, EntryBlock } from "./entry-block";
import { useAddressConfirmation } from "./use-address-confirmation";

/*
 * "Confirm your address" (spec "Confirm your address"): the block `/`
 * shows in place of "Name your workspace" while the signed-in account's
 * address is not confirmed on an installation that sends mail. Sign-up,
 * this step and the workspace's name are one screen whose block changes.
 *
 * - The sentence names the address the server holds ({email}).
 * - "I have confirmed" reads the account again; still unconfirmed, a
 *   quiet line under it says "Not confirmed yet. …". The page reads again
 *   by itself when the window gets the focus back, never on a timer.
 * - "Send the link again": a notice "Sent again to {email}." and the
 *   button waits 60 seconds, the seconds left as its reason. Too many
 *   mails, or a mail that could not be sent, is the block's one Banner.
 * - "Wrong address?" opens the address (selected) and "Change address
 *   and send"; an address that cannot be used is the field's error, the
 *   same sentence for every reason.
 * - Under it, the help line. The footer ("Signed in as {email}", "Sign
 *   out") is the entry frame's.
 */
export function ConfirmStep({ email: serverEmail }: { email: string }) {
  const t = useT("confirmAddress");
  const fields = useT("authFields");
  const step = useAddressConfirmation({ email: serverEmail });
  const [open, setOpen] = useState(false);
  const banner = useRef<HTMLDivElement>(null);
  const address = useRef<HTMLInputElement>(null);

  // A told failure takes the focus: the Banner, or the address field.
  const { error, changeError } = step;
  useEffect(() => {
    if (error !== null) banner.current?.focus();
  }, [error]);
  useEffect(() => {
    if (changeError !== null) address.current?.focus();
  }, [changeError]);

  // Opened: the current address, selected, to type over.
  useEffect(() => {
    if (!open) return;
    address.current?.focus();
    address.current?.select();
  }, [open]);

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = String(new FormData(event.currentTarget).get("email") ?? "");
    if (await step.change(typed)) setOpen(false);
  }

  const waiting = step.cooldown > 0;
  return (
    <EntryBlock
      title={t("title")}
      description={t("description", { email: step.email })}
      banner={error ? <EntryBanner message={error} bannerRef={banner} /> : null}
      links={t("help")}
    >
      <div data-testid="confirm-step" className="flex flex-col gap-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col">
            <Button
              type="button"
              size="form"
              loading={step.checking}
              onClick={() => step.check()}
            >
              {t("check")}
            </Button>
            {/* Always there, so its line is read out when it appears. */}
            <div role="status" data-testid="confirm-not-yet">
              {step.notYet && !step.checking ? (
                <p className="m-0 mt-2 text-[13px] leading-5 text-ink-muted">
                  {t("notYet")}
                </p>
              ) : null}
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="form"
            loading={step.resending}
            disabled={waiting}
            disabledReason={
              waiting ? t("cooldown", { seconds: step.cooldown }) : undefined
            }
            onClick={() => void step.resend()}
          >
            {t("resend")}
          </Button>
        </div>
        <Disclosure
          label={t("wrongAddress")}
          open={open}
          onOpenChange={setOpen}
          data-testid="confirm-wrong-address"
        >
          <form
            method="post"
            noValidate
            aria-busy={step.changing}
            onSubmit={(event) => void change(event)}
            className="flex flex-col gap-3"
          >
            <Field label={fields("email")} error={changeError ?? undefined}>
              <Input
                key={step.email}
                ref={address}
                name="email"
                type="email"
                autoComplete="email"
                defaultValue={step.email}
                required
                disabled={step.changing}
              />
            </Field>
            <Button
              type="submit"
              variant="secondary"
              size="form"
              loading={step.changing}
            >
              {t("change")}
            </Button>
          </form>
        </Disclosure>
      </div>
    </EntryBlock>
  );
}
