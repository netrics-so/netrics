"use client";

import { useState } from "react";

import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Heading } from "@netrics/ui/components/heading";
import { Input } from "@netrics/ui/components/input";

import { useLocale, useT } from "@/lib/i18n/client";

import type { StoreInstall } from "../use-store-install";
import { AppPicker } from "./app-picker";

/** The ids the wizard focuses on this step. */
export const PRODUCTS_FIELD = "store-install-products";
export const groupNameField = (id: string) => `product-${id}-name`;
export const groupAppsField = (id: string) => `product-${id}-apps`;

/** Suggestions shown at a time ("More suggestions" shows the next ones). */
const SUGGESTIONS = 5;

/*
 * Step 3, Products: "Link the same product across stores" (#783, #987).
 * Optional: without a link every app is its own product. Suggestions
 * (apps on one website domain, then of one name) are buttons that add a
 * link at once; each link is a Card with its name and an app picker,
 * where an app of another link is listed but cannot be ticked. A link
 * left without a name or apps is named on the review, not refused here.
 */
export function ProductsStep({
  install,
  error,
  showMissing,
}: {
  install: StoreInstall;
  /** What the server said about the links (an app in two of them). */
  error: string | null;
  /**
   * Say at each field what is missing: once the review has named it, not
   * while a link that was just added is being filled in.
   */
  showMissing: boolean;
}) {
  const t = useT("storeInstall");
  const locale = useLocale();
  const appNames = (keys: readonly string[]) =>
    new Intl.ListFormat(locale, { type: "conjunction" }).format(
      keys.map((key) => {
        const app = install.apps.find((entry) => entry.key === key);
        return app ? `${app.name} (${app.account})` : key;
      }),
    );
  const { state, suggestions } = install;
  const [page, setPage] = useState(0);
  // Links with an app an earlier link has too (the server refuses it).
  const shared = new Set(
    install.missing.flatMap((item) =>
      item.kind === "groupShared" ? [item.groupId] : [],
    ),
  );
  const pages = Math.max(1, Math.ceil(suggestions.length / SUGGESTIONS));
  const current = Math.min(page, pages - 1);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex min-w-0 flex-col gap-2">
        <Heading>{t("products.title")}</Heading>
        <p className="m-0 text-sm leading-5 text-ink-muted">
          {t("products.help")}
        </p>
      </div>
      {suggestions.length ? (
        <FieldGroup label={t("products.suggestions")}>
          <div className="flex min-w-0 flex-wrap gap-2">
            {suggestions
              .slice(current * SUGGESTIONS, (current + 1) * SUGGESTIONS)
              .map((choices) => (
                <Button
                  key={choices[0]!.key}
                  variant="secondary"
                  size="small"
                  icon="plus"
                  onClick={() => install.addGroup(choices)}
                >
                  {t("products.suggestion", { name: choices[0]!.name })}
                </Button>
              ))}
            {pages > 1 ? (
              <Button
                variant="ghost"
                size="small"
                onClick={() => setPage((value) => (value + 1) % pages)}
              >
                {t("products.moreSuggestions")}
              </Button>
            ) : null}
          </div>
        </FieldGroup>
      ) : null}
      <FieldGroup
        id={PRODUCTS_FIELD}
        label={t("products.label")}
        optionalLabel={t("products.optional")}
        {...(error ? { error } : {})}
      >
        <div className="flex min-w-0 flex-col gap-4">
          {state.groups.length === 0 ? (
            <p className="m-0 text-sm leading-5 text-ink-muted">
              {t("products.none")}
            </p>
          ) : null}
          {state.groups.map((group, at) => {
            const taken = new Set(
              state.groups
                .filter((other) => other.id !== group.id)
                .flatMap((other) => other.keys),
            );
            return (
              <Card
                key={group.id}
                as="div"
                title={t("products.card", { index: at + 1 })}
                actions={
                  <Button
                    variant="ghost"
                    size="small"
                    icon="trash"
                    onClick={() => install.removeGroup(group.id)}
                  >
                    {t("products.remove", { index: at + 1 })}
                  </Button>
                }
              >
                <div className="flex min-w-0 flex-col gap-4">
                  <Field
                    label={t("products.name")}
                    {...(showMissing && !group.name.trim()
                      ? { error: t("products.nameMissing") }
                      : {})}
                  >
                    <Input
                      id={groupNameField(group.id)}
                      value={group.name}
                      maxLength={100}
                      autoComplete="off"
                      onChange={(event) =>
                        install.renameGroup(group.id, event.target.value)
                      }
                    />
                  </Field>
                  <Field
                    label={t("products.apps")}
                    {...(showMissing && shared.has(group.id)
                      ? { error: t("products.appsShared") }
                      : group.keys.length
                        ? { description: appNames(group.keys) }
                        : showMissing
                          ? { error: t("products.appsMissing") }
                          : {})}
                  >
                    <AppPicker
                      id={groupAppsField(group.id)}
                      multiple
                      apps={install.apps}
                      taken={taken}
                      value={group.keys}
                      onValueChange={(keys) =>
                        install.setGroupApps(group.id, keys)
                      }
                      refreshing={install.refreshing}
                      refreshFailed={install.refreshFailed}
                      onRetry={() => void install.refreshApps()}
                    />
                  </Field>
                </div>
              </Card>
            );
          })}
          <div className="flex">
            <Button
              variant="secondary"
              icon="plus"
              disabled={install.apps.length === 0}
              onClick={() => install.addGroup()}
            >
              {t("products.add")}
            </Button>
          </div>
        </div>
      </FieldGroup>
    </div>
  );
}
