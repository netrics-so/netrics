"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import type { StoreTemplateProducts } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Heading } from "@netrics/ui/components/heading";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { dataHref, templatesHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import { storeUpdatePath } from "@/lib/store-updates";

import { BannerSlot } from "./banner-slot";
import { LINK_MAX, useProductLinks } from "./use-product-links";

type App = StoreTemplateProducts["products"][number]["apps"][number];

/*
 * The Products tab (plan Task 24; #783, #987): "Link the same product
 * across stores". The products that link apps, each a ticked box (untick
 * to unlink it on save), and the suggested links (apps on one website
 * domain, then of one name, in different stores), ticked (untick to leave
 * one out). One Save sends the change; a notice says the app slides follow
 * through the dashboard update, with the way to it, and the page reads
 * the install again (its header then offers the update).
 *
 * A dashboard of one app keeps its links here: the mapping table in Data
 * & measures edits them. The form holds its own draft and leave guard.
 * When the tables changed meanwhile, the save-conflict Banner offers
 * "Load theirs" and "Save mine anyway".
 */
export function ProductsTab({
  workspaceId,
  requestId,
  products,
  accounts,
  fixedApp,
}: {
  workspaceId: string;
  requestId: string;
  products: StoreTemplateProducts;
  /** Source names by id, to tell the stores' accounts apart. */
  accounts: Readonly<Record<string, string>>;
  /** The dashboard shows one app: its filter names the product. */
  fixedApp: boolean;
}) {
  const t = useT("installedPortfolio");
  const common = useT("storeTemplate");
  const wizard = useT("storeInstall");
  const locale = useLocale();
  const router = useRouter();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const form = useProductLinks({
    workspaceId,
    requestId,
    products,
    leave: {
      label: wizard("back"),
      onLeave: () => router.push(templatesHref(workspaceId)),
    },
    changedText: (names) =>
      t("products.changedMeanwhile", {
        names: new Intl.ListFormat(locale, { type: "conjunction" }).format(
          names,
        ),
      }),
  });
  // Left (Leave, another tab): a save that answers afterwards says and
  // refreshes nothing.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // While a save is on its way the work is being saved, not dropped:
  // leaving does not ask to leave without saving (the save lands).
  const leaveDialog = useLeaveGuard(form.dirty && !form.saving, t("unsaved"), {
    history: true,
  });
  const store = (app: App) =>
    t("products.storeLine", {
      store:
        app.connectorId === "google-play"
          ? common("googlePlay")
          : common("appStoreConnect"),
      account: accounts[app.connectionId] ?? app.connectionId,
    });
  const appsOf = (apps: readonly App[]) =>
    apps.map((app) => `${app.name} (${store(app)})`).join(" · ");
  const mapping = (
    <div className="flex">
      <Button variant="secondary" size="small" asChild>
        <Link href={dataHref(workspaceId)}>{t("products.mapping")}</Link>
      </Button>
    </div>
  );

  if (fixedApp)
    return (
      <div className="flex max-w-180 min-w-0 flex-col gap-4">
        <Heading>{t("products.title")}</Heading>
        <p className="m-0 text-sm leading-5 text-ink-muted">
          {t("products.fixedApp")}
        </p>
        {mapping}
      </div>
    );

  async function save() {
    if (!(await form.save()) || !alive.current) return;
    notify({
      kind: "success",
      title: t("products.saved"),
      detail: t("products.savedDetail"),
      action: {
        label: t("products.review"),
        onAction: () => router.push(storeUpdatePath(workspaceId, requestId)),
      },
    });
    // The header offers the update the changed apps call for.
    refreshRoute();
  }

  const busy = form.saving || form.conflict.pending !== null;
  const changes = form.linking + form.unlinking;
  const summary = t("products.summary", {
    link: form.linking,
    unlink: form.unlinking,
  }).trim();
  return (
    // The Page holds its direct children full width: the readable column
    // is the box inside.
    <div className="min-w-0">
      <div className="flex max-w-180 min-w-0 flex-col gap-6">
        {leaveDialog}
        {/* The page's one Banner: a save conflict outranks the page's note. */}
        <BannerSlot note={null} urgent={form.conflict.banner} />
        <div className="flex min-w-0 flex-col gap-2">
          <Heading>{t("products.title")}</Heading>
          <p className="m-0 text-sm leading-5 text-ink-muted">
            {t("products.description")}
          </p>
        </div>
        <FieldGroup
          label={t("products.linked")}
          {...(form.linked.length
            ? { description: t("products.linkedDescription") }
            : {})}
        >
          {form.linked.length ? (
            <div className="flex min-w-0 flex-col gap-1">
              {form.linked.map((product) => (
                <Checkbox
                  key={product.productId}
                  label={product.name}
                  description={
                    form.keeps(product.productId)
                      ? appsOf(product.apps)
                      : t("products.unlinkedLine", {
                          apps: appsOf(product.apps),
                        })
                  }
                  checked={form.keeps(product.productId)}
                  onCheckedChange={(checked) =>
                    form.keepLink(product.productId, checked)
                  }
                  {...(product.notEditable
                    ? {
                        disabled: true,
                        disabledReason: t("products.notEditable"),
                      }
                    : busy
                      ? { disabled: true }
                      : {})}
                />
              ))}
            </div>
          ) : (
            <p className="m-0 text-sm leading-5 text-ink-muted">
              {t("products.none")}
            </p>
          )}
        </FieldGroup>
        <FieldGroup label={t("products.suggestions")}>
          {form.suggestions.length ? (
            <div className="flex min-w-0 flex-col gap-1">
              {form.suggestions.map((suggestion) => (
                <Checkbox
                  key={suggestion.key}
                  label={t(
                    suggestion.byDomain
                      ? "products.suggestionDomain"
                      : "products.suggestion",
                    { name: suggestion.name },
                  )}
                  description={suggestion.apps.map(store).join(" · ")}
                  checked={suggestion.chosen}
                  onCheckedChange={(checked) =>
                    form.toggleSuggestion(suggestion.key, checked)
                  }
                  {...(suggestion.tooLarge
                    ? {
                        disabled: true,
                        disabledReason: t("products.tooManyApps", {
                          count: suggestion.apps.length,
                          max: LINK_MAX,
                        }),
                      }
                    : busy
                      ? { disabled: true }
                      : {})}
                />
              ))}
            </div>
          ) : (
            <p className="m-0 text-sm leading-5 text-ink-muted">
              {t("products.noSuggestions")}
            </p>
          )}
        </FieldGroup>
        {form.overflow ? (
          <p className="m-0 text-[13px] leading-5 text-ink-muted">
            {t("products.overflow", form.overflow)}
          </p>
        ) : null}
        {form.error ? (
          <p role="alert" className="m-0 text-sm leading-5 text-bad">
            {form.error}
          </p>
        ) : null}
        {/* What Save does, then Save at the start of the row, as Review
            changes (Apps) and Save app identity (Identity). */}
        <div className="flex min-w-0 flex-col gap-2">
          <p
            role="status"
            className="m-0 text-[13px] leading-5 text-ink-muted tabular-nums"
          >
            {summary}
          </p>
          <Actions>
            <Button
              icon="check"
              loading={form.saving}
              disabled={changes === 0}
              {...(changes === 0
                ? { disabledReason: t("products.nothingReason") }
                : {})}
              onClick={() => void save()}
            >
              {form.saving ? t("products.saving") : t("products.save")}
            </Button>
          </Actions>
        </div>
        {mapping}
      </div>
    </div>
  );
}
