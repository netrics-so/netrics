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

import {
  FormFailure,
  useFormFlyout,
  useOpenings,
} from "@/components/form-flyout";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { ApiError, apiErrorMessage, createTheme } from "@/lib/api";
import { themeHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useUntilLeft } from "@/lib/use-until-left";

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
 * shows at the name, any other failure at the top of the form, which
 * takes the focus; nothing typed is lost, and a double click sends once.
 * Each opening is a new form (components/form-flyout).
 */
type NewThemeFlyoutProps = {
  workspaceId: string;
  open: boolean;
  builtins: readonly ThemeCard[];
  onOpenChange: (open: boolean) => void;
};

export function NewThemeFlyout(props: NewThemeFlyoutProps) {
  const opening = useOpenings(props.open);
  if (opening === 0) return null;
  return <NewThemePanel key={opening} {...props} />;
}

function NewThemePanel({
  workspaceId,
  open,
  builtins,
  onOpenChange,
}: NewThemeFlyoutProps) {
  const t = useT("themes.list");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const formId = `${useId()}new-theme`;
  const firstBase = builtins[0]?.base ?? "netrics_dark";
  const [name, setName] = useState("");
  const [base, setBase] = useState<string>(firstBase);
  const [nameError, setNameError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    message: string;
    attempt: number;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const busy = useRef(false);
  const waitToLeave = useUntilLeft();

  const flyout = useFormFlyout({
    open,
    dirty: !done && (name.trim() !== "" || base !== firstBase),
    busy: pending,
    onClose: () => onOpenChange(false),
    discard: { title: t("discardTitle"), text: t("discardText") },
  });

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
    setFailure(null);
    try {
      const { theme } = await createTheme(workspaceId, {
        name: trimmed,
        base: chosen.base,
      });
      // Clean first, then on to the editor: no question on the way.
      setDone(true);
      router.push(themeHref(workspaceId, theme.id));
      // A navigation that never lands: the flyout can be closed again
      // (Create stays done: the theme is made, and is in the list).
      waitToLeave(() => setPending(false));
    } catch (cause) {
      busy.current = false;
      setPending(false);
      const message = apiErrorMessage(cause, locale);
      if (cause instanceof ApiError && cause.code === "theme_name_taken")
        setNameError(message);
      else
        setFailure((last) => ({ message, attempt: (last?.attempt ?? 0) + 1 }));
    }
  }

  return (
    <>
      <GuardedFlyout
        {...flyout.flyoutProps}
        title={t("newTheme")}
        description={t("flyoutDescription")}
        icon={<Icon name="palette" size={18} />}
        closeLabel={common("close")}
        data-testid="new-theme-flyout"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={flyout.requestClose}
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
          <FormFailure
            title={failure?.message ?? null}
            attempt={failure?.attempt ?? 0}
          />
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
      {flyout.dialog}
    </>
  );
}
