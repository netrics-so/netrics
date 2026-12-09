"use client";

import { CardOption, CardOptionGroup } from "@netrics/ui/components/card";
import { Icon } from "@netrics/ui/components/icon";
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
