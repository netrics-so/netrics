"use client";

import Link from "next/link";
import { useState } from "react";

import type { Locale } from "@netrics/domain";
import { Avatar } from "@netrics/ui/components/avatar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@netrics/ui/components/popover";
import {
  PopoverGroup,
  PopoverItem,
  PopoverSeparator,
} from "@netrics/ui/components/popover-list";

import { useT } from "@/lib/i18n/client";
import { useSignOut } from "@/lib/use-sign-out";

import { LanguageSetting } from "./language-setting";
import { ThemeSetting } from "./theme-setting";

/*
 * The account menu behind the avatar at the right of the top bar (spec
 * "Top bar"): who is signed in, the account settings and the status page
 * (in the site frame, on phones, "Back to the app" before them),
 * the theme and the language, and signing out. A popover rather than a
 * role="menu": the two settings are radio groups, which a menu may not
 * hold. Its links and sign out are rows reached with Tab and the arrow
 * keys; Escape closes it and gives the focus back to the avatar.
 */

export interface AccountMenuProps {
  userName: string;
  /** The user's stored language; null is Auto. */
  language: Locale | null;
  /**
   * The first item, below 720 px only: the site frame's "Back to the
   * app", whose button the bar has no room for on phones.
   */
  back?: { href: string; label: string };
}

export function AccountMenu({ userName, language, back }: AccountMenuProps) {
  const t = useT("shell.account");
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const { pending, failed, signOut } = useSignOut();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-testid="account-menu"
        className="shrink-0 cursor-pointer rounded-full transition-[scale] duration-fast ease-standard outline-none focus-visible:focus-ring motion-safe:active:scale-[0.94]"
      >
        <Avatar
          name={userName}
          aria-hidden="true"
          className="max-phone:size-11"
        />
        {/* The name, as text: the initials are decorative (aria-hidden),
            so no visible text differs from it (WCAG 2.5.3). */}
        <span className="sr-only">{t("label", { name: userName })}</span>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="end"
        aria-label={t("popover")}
        data-testid="account-menu-popover"
        className="w-[min(20rem,var(--available-width))] gap-0 p-1.5"
      >
        <div className="flex min-w-0 items-center gap-2.5 px-2.5 pt-1.5 pb-2.5">
          <Avatar name={userName} size="small" aria-hidden="true" />
          <strong className="min-w-0 flex-1 font-semibold break-words">
            {userName}
          </strong>
        </div>
        <PopoverSeparator />
        <PopoverGroup>
          {back ? (
            <PopoverItem
              icon="chevron-left"
              render={<Link href={back.href} />}
              onClick={close}
              className="phone:hidden"
            >
              {back.label}
            </PopoverItem>
          ) : null}
          <PopoverItem
            icon="account"
            render={<Link href="/settings/account" />}
            onClick={close}
          >
            {t("settings")}
          </PopoverItem>
          <PopoverItem
            icon="activity"
            render={<Link href="/status" />}
            onClick={close}
          >
            {t("status")}
          </PopoverItem>
        </PopoverGroup>
        <PopoverSeparator />
        <div className="flex min-w-0 flex-col gap-3 px-2.5 pt-1.5 pb-2.5">
          <ThemeSetting />
          <LanguageSetting language={language} />
        </div>
        <PopoverSeparator />
        <PopoverItem
          icon="sign-out"
          tone="danger"
          pending={pending}
          disabled={pending}
          onClick={() => void signOut()}
        >
          {pending ? t("signingOut") : t("signOut")}
        </PopoverItem>
        {failed ? (
          <p
            role="alert"
            className="m-0 px-2.5 pt-1 pb-1.5 text-xs leading-4 break-words text-bad"
          >
            {t("signOutFailed")}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
