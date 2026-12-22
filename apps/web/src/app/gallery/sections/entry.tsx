import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { Logo } from "@netrics/ui/components/logo";
import { PasswordInput } from "@netrics/ui/components/password-input";
import { TextLink } from "@netrics/ui/components/text-link";

import { getT } from "@/lib/i18n/server";

import {
  GalleryGroup,
  GalleryRow,
  GalleryState,
  GallerySection,
} from "../section";
import { EntryColumn, LogoGround } from "./entry-examples";

/* An obviously fake value, the same in every run. */
const FAKE_PASSWORD = "correct-horse-0000";

/**
 * Minimum sizes: the width given to Logo holds the clear space, so the
 * drawing itself is the brand's minimum (BRAND.md): the symbol's file
 * 28 px (32 px with its clear space), the lockup 110 px (124 px), the
 * name in tiles a 28 px tile (176 px).
 *
 * The entry pages' own parts (spec "New and extended components"): Logo
 * in each variant on surface, background and graphite, at the minimum
 * sizes and with its flip (still under reduced motion and in the
 * snapshots, which take the end of the flip); PasswordInput empty,
 * filled, shown, with an error, disabled, with the field's own link
 * after it in the tab order ("Forgot password?") and at 320 px; the
 * terms box (a required Checkbox with links in its label), unticked and
 * with its error. The
 * "shown" example is pressed by the visual check before its snapshot.
 */
export async function EntrySection() {
  const t = await getT("gallery.entry");
  const auth = await getT("entryFrame");
  const captions = {
    symbol: t("variants.symbol"),
    horizontal: t("variants.horizontal"),
    board: t("variants.board"),
  };
  const reveal = auth("showPassword");
  const termsLink = (key: string, text: string) => (
    <TextLink key={key} href={`#${key}`}>
      {text}
    </TextLink>
  );
  const termsLabel = t.rich("terms", {
    terms: termsLink("terms", t("termsLink")),
    privacy: termsLink("privacy", t("privacyLink")),
  });
  const name = auth("logoLabel");
  return (
    <GallerySection name="entry" heading={t("heading")}>
      <GalleryGroup label={t("logos")}>
        <div className="grid min-w-0 gap-4 narrow:grid-cols-3">
          <LogoGround
            ground="surface"
            label={t("grounds.surface")}
            name={name}
            captions={captions}
          />
          <LogoGround
            ground="background"
            label={t("grounds.background")}
            name={name}
            captions={captions}
          />
          <LogoGround
            ground="graphite"
            label={t("grounds.graphite")}
            name={name}
            captions={captions}
          />
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("minimum")}>
        <GalleryRow>
          <div className="flex flex-wrap items-end gap-8">
            <GalleryState caption={t("minimumSymbol")}>
              <Logo variant="symbol" label={name} className="w-8" />
            </GalleryState>
            <GalleryState caption={t("minimumHorizontal")}>
              <Logo variant="horizontal" label={name} className="w-[124px]" />
            </GalleryState>
            <GalleryState caption={t("minimumBoard")}>
              <Logo variant="board" label={name} className="w-44" />
            </GalleryState>
          </div>
        </GalleryRow>
      </GalleryGroup>
      <GalleryGroup label={t("flip")}>
        <div data-testid="gallery-entry-flip" className="flex flex-wrap gap-4">
          <Logo variant="board" flip label={name} className="w-56" />
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("passwords")}>
        <div className="grid min-w-0 gap-8 compact:grid-cols-2">
          <EntryColumn>
            <GalleryState caption={t("empty")}>
              <div className="w-full">
                <Field label={t("password")}>
                  <PasswordInput
                    autoComplete="current-password"
                    revealLabel={reveal}
                  />
                </Field>
              </div>
            </GalleryState>
            <GalleryState caption={t("filled")}>
              <div className="w-full">
                <Field label={t("newPassword")} description={t("atLeast")}>
                  <PasswordInput
                    autoComplete="new-password"
                    revealLabel={reveal}
                    defaultValue={FAKE_PASSWORD}
                  />
                </Field>
              </div>
            </GalleryState>
            <GalleryState caption={t("shown")}>
              <div className="w-full" data-testid="gallery-password-shown">
                <Field label={t("newPassword")} description={t("atLeast")}>
                  <PasswordInput
                    autoComplete="new-password"
                    revealLabel={reveal}
                    defaultValue={FAKE_PASSWORD}
                  />
                </Field>
              </div>
            </GalleryState>
          </EntryColumn>
          <EntryColumn>
            <GalleryState caption={t("withError")}>
              <div className="w-full">
                <Field label={t("newPassword")} error={t("error")}>
                  <PasswordInput
                    autoComplete="new-password"
                    revealLabel={reveal}
                    defaultValue="short"
                  />
                </Field>
              </div>
            </GalleryState>
            <GalleryState caption={t("disabled")}>
              <div className="w-full">
                <Field label={t("password")}>
                  <PasswordInput
                    autoComplete="current-password"
                    revealLabel={reveal}
                    defaultValue={FAKE_PASSWORD}
                    disabled
                  />
                </Field>
              </div>
            </GalleryState>
            <GalleryState caption={t("withAction")}>
              <div className="w-full" data-testid="gallery-password-action">
                <Field
                  label={t("password")}
                  actionsAfterControl
                  actions={
                    <TextLink href="#forgot" size="small">
                      {t("forgot")}
                    </TextLink>
                  }
                >
                  <PasswordInput
                    autoComplete="current-password"
                    revealLabel={reveal}
                  />
                </Field>
              </div>
            </GalleryState>
          </EntryColumn>
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("parts")}>
        <div className="grid min-w-0 gap-8 compact:grid-cols-2">
          <EntryColumn>
            <GalleryState caption={t("formButton")}>
              <div className="flex w-full flex-col gap-3">
                <Button type="button" size="form">
                  {t("signIn")}
                </Button>
                <Button type="button" size="form" loading>
                  {t("signingIn")}
                </Button>
              </div>
            </GalleryState>
            <GalleryState caption={t("termsBox")}>
              <div className="flex w-full flex-col">
                <Checkbox
                  name="gallery-terms"
                  required
                  defaultChecked={false}
                  label={termsLabel}
                />
                <Checkbox
                  name="gallery-terms-error"
                  required
                  defaultChecked={false}
                  label={termsLabel}
                  error={t("termsError")}
                />
              </div>
            </GalleryState>
          </EntryColumn>
          <EntryColumn>
            <GalleryState caption={t("links")}>
              <p className="m-0 text-sm leading-5 text-ink-muted">
                {t("noAccount")}{" "}
                <TextLink href="#signup">{t("createOne")}</TextLink>
              </p>
            </GalleryState>
            <GalleryState caption={t("smallLink")}>
              <TextLink href="#status" size="small">
                {t("status")}
              </TextLink>
            </GalleryState>
          </EntryColumn>
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("narrow")}>
        <EntryColumn narrow>
          <Field
            label={t("long")}
            actionsAfterControl
            actions={
              <TextLink href="#forgot" size="small">
                {t("forgot")}
              </TextLink>
            }
            description={t("atLeast")}
          >
            <PasswordInput
              autoComplete="new-password"
              revealLabel={reveal}
              defaultValue={FAKE_PASSWORD}
            />
          </Field>
        </EntryColumn>
      </GalleryGroup>
    </GallerySection>
  );
}
