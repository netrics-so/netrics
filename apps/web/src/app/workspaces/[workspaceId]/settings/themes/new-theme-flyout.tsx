"use client";

import { Button } from "@netrics/ui/components/button";
import { CardOption, CardOptionGroup } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { Input } from "@netrics/ui/components/input";
import {
  SlideThumbnail,
  type SlideStub,
} from "@netrics/ui/components/slide-thumbnail";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { ApiError, apiErrorMessage, createTheme } from "@/lib/api";
import { themeHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

import type { ThemeCard } from "./theme-rows";

/** A slide in a theme's colours, small: a header line and three widgets. */
const SWATCH: readonly SlideStub[] = [
  { left: 0, top: 0, width: 48, height: 46 },
  { left: 52, top: 0, width: 48, height: 46 },
  { left: 0, top: 54, width: 100, height: 46, kind: "chart" },
];

/**
 * The "New theme" flyout of the Themes page (`?new=1`, spec "Themes"):
 * a name and the built-in to start from, as cards with a small slide in
 * its colours (the first chosen). Create makes the theme and opens its
 * editor. Typed input is unsaved work: closing asks before it is dropped,
 * and so do Back, a link or the palette (GuardedFlyout). A refused name
 * shows at the name, any other failure as an error notice; nothing typed
 * is lost, and a double click sends once.
 */
export function NewThemeFlyout({
  workspaceId,
  open,
  builtins,
  onOpenChange,
}: {
  workspaceId: string;
  open: boolean;
  builtins: readonly ThemeCard[];
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT("themes.list");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const notify = useNotify();
  const confirm = useConfirmation();
  const formId = `${useId()}new-theme`;
  const firstBase = builtins[0]?.base ?? "netrics_dark";
  const [name, setName] = useState("");
  const [base, setBase] = useState<string>(firstBase);
  const [nameError, setNameError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const busy = useRef(false);
  const asking = useRef(false);

  // Each opening starts a new form: the flyout stays mounted so it can
  // slide out, and what was typed last time is gone with it.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName("");
      setBase(firstBase);
      setNameError(null);
      setPending(false);
      setDone(false);
      busy.current = false;
    }
  }

  const dirty = !done && (name.trim() !== "" || base !== firstBase);

  async function askToDiscard() {
    if (asking.current || pending) return;
    asking.current = true;
    const discard = await confirm.ask({
      title: t("discardTitle"),
      text: t("discardText"),
      confirm: t("discard"),
      cancel: t("keepEditing"),
      destructive: true,
    });
    asking.current = false;
    if (discard) onOpenChange(false);
  }
  const requestClose = () =>
    pending ? undefined : dirty ? void askToDiscard() : onOpenChange(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(t("nameRequired"));
      return;
    }
    const chosen = builtins.find((theme) => theme.base === base);
    if (!chosen) return;
    busy.current = true;
    setPending(true);
    setNameError(null);
    try {
      const { theme } = await createTheme(workspaceId, {
        name: trimmed,
        base: chosen.base,
      });
      // Clean first, then on to the editor: no question on the way.
      setDone(true);
      router.push(themeHref(workspaceId, theme.id));
    } catch (cause) {
      busy.current = false;
      setPending(false);
      const message = apiErrorMessage(cause, locale);
      if (cause instanceof ApiError && cause.code === "theme_name_taken")
        setNameError(message);
      else notify({ kind: "error", title: message });
    }
  }

  return (
    <>
      <GuardedFlyout
        open={open}
        // Closed this way only when nothing is unsaved, or after Leave at
        // browser Back (GuardedFlyout): no second question.
        onOpenChange={(next) =>
          next || pending ? undefined : onOpenChange(false)
        }
        title={t("newTheme")}
        description={t("flyoutDescription")}
        icon={<Icon name="palette" size={18} />}
        closeLabel={common("close")}
        dirty={dirty}
        onDiscardRequest={() => void askToDiscard()}
        data-testid="new-theme-flyout"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={requestClose}
            >
              {common("cancel")}
            </Button>
            <Button type="submit" form={formId} loading={pending || done}>
              {t("create")}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          className="flex min-w-0 flex-col gap-5"
          onSubmit={(event) => void submit(event)}
          noValidate
        >
          <Field label={t("name")} {...(nameError ? { error: nameError } : {})}>
            <Input
              name="name"
              autoComplete="off"
              maxLength={100}
              value={name}
              disabled={pending}
              onChange={(event) => {
                setName(event.target.value);
                setNameError(null);
              }}
            />
          </Field>
          <CardOptionGroup
            label={t("startFrom")}
            value={base}
            onValueChange={setBase}
            disabled={pending}
            columns={2}
          >
            {builtins.map((theme) => (
              <CardOption
                key={theme.base}
                value={theme.base}
                title={theme.name}
                icon={
                  <SlideThumbnail
                    size="small"
                    aspectRatio={16 / 9}
                    colors={{
                      background: theme.tokens.background,
                      surface: theme.tokens.surface,
                      border: theme.tokens.border,
                      accent: theme.tokens.accent,
                    }}
                    stubs={SWATCH}
                  />
                }
              />
            ))}
          </CardOptionGroup>
        </form>
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}
