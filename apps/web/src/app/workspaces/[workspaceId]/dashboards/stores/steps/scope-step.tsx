"use client";

import { Field } from "@netrics/ui/components/field";
import { Heading } from "@netrics/ui/components/heading";
import { RadioGroup } from "@netrics/ui/components/radio-group";

import { useT } from "@/lib/i18n/client";

import type { StoreInstall } from "../use-store-install";
import { AppPicker } from "./app-picker";

/** The id the wizard focuses for an error about the chosen app. */
export const APP_FIELD = "store-install-app";

/*
 * Step 2, Scope: every app of the chosen sources (an overview, then a
 * slide per app), or one app (or the product it is linked into on the
 * next step) on one slide, chosen in the app picker.
 */
export function ScopeStep({
  install,
  appError,
}: {
  install: StoreInstall;
  /** Why Continue did not go on, or what the server said about the app. */
  appError: string | null;
}) {
  const t = useT("storeInstall");
  const { state } = install;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Heading>{t("scope.title")}</Heading>
      <RadioGroup
        label={t("scope.label")}
        value={state.mode}
        onValueChange={(value) =>
          install.setMode(value === "app" ? "app" : "portfolio")
        }
        options={[
          {
            value: "portfolio",
            label: t("scope.portfolio"),
            description: t("scope.portfolioHelp"),
          },
          {
            value: "app",
            label: t("scope.single"),
            description: t("scope.singleHelp"),
          },
        ]}
      />
      {state.mode === "app" ? (
        <Field
          label={t("scope.app")}
          description={t("scope.appHelp")}
          {...(appError ? { error: appError } : {})}
        >
          <AppPicker
            id={APP_FIELD}
            apps={install.apps}
            value={state.scope || null}
            onValueChange={(value) => install.setScope(value)}
            refreshing={install.refreshing}
            refreshFailed={install.refreshFailed}
            onRetry={() => void install.refreshApps()}
          />
        </Field>
      ) : null}
    </div>
  );
}
