"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@netrics/ui/components/button";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Verbatim } from "@netrics/ui/components/verbatim";

import { useT } from "@/lib/i18n/client";

import { EntryBanner, EntryBlock } from "./entry-block";
import { EntryMuted } from "./entry-muted";
import { useAddressConfirmation } from "./use-address-confirmation";
import { useEntryForm } from "./use-entry-form";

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
  // Which of the two told its failure last: the block has one Banner.
  const [last, setLast] = useState<"resend" | "change">("change");
  const address = useRef<HTMLInputElement>(null);
  const form = useEntryForm<"email">({
    submit: async (data) => {
      setLast("change");
      const outcome = await step.change(String(data.get("email") ?? ""));
      if (outcome === "changed") {
        setOpen(false);
        return "done";
      }
      if (outcome === "busy") return "done";
      if (outcome === "leaving") return null;
      return outcome;
    },
  });

  // A failed resend takes the focus as the form's failures do (the
  // field's error and the form's Banner: useEntryForm).
  const { error } = step;
  const { bannerRef } = form;
  useEffect(() => {
    if (error !== null) bannerRef.current?.focus();
  }, [error, bannerRef]);

  // Opened: the current address, selected, to type over.
  useEffect(() => {
    if (!open) return;
    address.current?.focus();
    address.current?.select();
  }, [open]);

  function resend() {
    setLast("resend");
    void step.resend();
  }

  // After a resend only its own outcome shows: a change's earlier failure
  // ("could not be sent") would contradict "Sent again". A change clears
  // the resend's failure itself (useAddressConfirmation).
  const message = last === "resend" ? error : (form.formError ?? error);
  const waiting = step.cooldown > 0;
  return (
    <EntryBlock
      title={t("title")}
      description={t.rich("description", {
        email: <Verbatim key="email">{step.email}</Verbatim>,
      })}
      banner={
        message ? (
          <EntryBanner message={message} bannerRef={form.bannerRef} />
        ) : null
      }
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
                <EntryMuted className="mt-2">{t("notYet")}</EntryMuted>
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
            onClick={resend}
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
            {...form.formProps}
            method="post"
            data-testid="confirm-change-form"
            className="flex flex-col gap-3"
          >
            <Field label={fields("email")} error={form.fieldError("email")}>
              <Input
                key={step.email}
                ref={address}
                name="email"
                type="email"
                autoComplete="email"
                defaultValue={step.email}
                required
                disabled={form.pending}
              />
            </Field>
            <Button
              type="submit"
              variant="secondary"
              size="form"
              loading={form.pending}
              loadingLabel={t("changing")}
            >
              {t("change")}
            </Button>
          </form>
        </Disclosure>
      </div>
    </EntryBlock>
  );
}
