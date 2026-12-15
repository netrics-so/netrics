"use client";

import { CardOption, CardOptionGroup } from "@netrics/ui/components/card";
import { Icon } from "@netrics/ui/components/icon";
import { RatioGlyph } from "@netrics/ui/components/ratio-glyph";
import { useState } from "react";

import { useT } from "@/lib/i18n/client";

/*
 * The card examples that keep state: a CardOptionGroup is controlled
 * (value + onValueChange), so it lives in a client component and stays
 * usable by keyboard and pointer in the gallery.
 */

/** How a source signs in: three option cards, the last one disabled. */
export function SignInOptions() {
  const t = useT("gallery.cards");
  const [value, setValue] = useState<string | null>("oauth");
  return (
    <CardOptionGroup
      label={t("optionsLabel")}
      value={value}
      onValueChange={setValue}
      columns={3}
      data-testid="gallery-card-options"
    >
      <CardOption
        value="oauth"
        icon={<Icon name="shield" size={20} />}
        title={t("oauth")}
        description={t("oauthDescription")}
      />
      <CardOption
        value="api-key"
        icon={<Icon name="api" size={20} />}
        title={t("apiKey")}
        description={t("apiKeyDescription")}
      />
      <CardOption
        value="sso"
        icon={<Icon name="team" size={20} />}
        title={t("sso")}
        description={t("ssoDescription")}
        disabled
      />
    </CardOptionGroup>
  );
}

/**
 * A screen's format: option cards with a RatioGlyph as the icon, as the
 * Screens and Studio pickers will use them. The glyph is decorative: the
 * card's title and description say the format.
 */
export function FormatOptions() {
  const t = useT("gallery.cards");
  const [value, setValue] = useState<string | null>("landscape");
  // The preview formats in the Studio's order, and the scroll view.
  const formats = [
    { value: "landscape", aspectRatio: 16 / 9 },
    { value: "portrait", aspectRatio: 9 / 16 },
    { value: "ultrawide", aspectRatio: 21 / 9 },
    { value: "standard", aspectRatio: 4 / 3 },
    { value: "standardPortrait", aspectRatio: 3 / 4 },
    { value: "scroll", aspectRatio: null },
  ] as const;
  return (
    <CardOptionGroup
      label={t("formatsLabel")}
      value={value}
      onValueChange={setValue}
      columns={3}
      data-testid="gallery-format-options"
    >
      {formats.map((format) => (
        <CardOption
          key={format.value}
          value={format.value}
          icon={
            format.aspectRatio === null ? (
              <RatioGlyph scroll />
            ) : (
              <RatioGlyph aspectRatio={format.aspectRatio} />
            )
          }
          title={t(format.value)}
          description={t(`${format.value}Description`)}
        />
      ))}
    </CardOptionGroup>
  );
}
