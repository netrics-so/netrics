"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type {
  StoreProductPricing,
  StoreTemplateProducts,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Combobox } from "@netrics/ui/components/combobox";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { Icon } from "@netrics/ui/components/icon";
import { Select } from "@netrics/ui/components/select";

import { ApiError, apiErrorMessage } from "@/lib/api";
import { sourcesHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";

import { BannerSlot, type PageNote } from "./banner-slot";
import { useProductIdentity } from "./use-product-identity";

type Product = StoreTemplateProducts["products"][number];

/*
 * The Identity tab (plan Task 24; #708, #740; spec: "Identity's table
 * uses the width"): one row per product, its icon, name and stores, then
 * "Paid or free" (a Select: automatic says which it is now) and its
 * website (a Combobox of the Vercel projects, searched, "No website"
 * first). Under a row: why it cannot be changed, "Use app icon" when its
 * icon could not be fetched, and a suggested website with "Use it". The
 * icons that could not be loaded are counted above the table, with
 * Retry. Save sends the changed rows; a notice says it saved.
 *
 * The form holds its own draft and leave guard. Without a Vercel
 * source the website column says how to get one.
 */
export function IdentityTab({
  workspaceId,
  requestId,
  products,
  note,
}: {
  workspaceId: string;
  requestId: string;
  products: StoreTemplateProducts;
  /** The page's note, for the page's one Banner (banner-slot.tsx). */
  note: PageNote;
}) {
  const t = useT("installedPortfolio");
  const s = useT("storeTemplate");
  const locale = useLocale();
  const notify = useNotify();
  const form = useProductIdentity({ workspaceId, requestId, products });
  const leaveDialog = useLeaveGuard(form.dirty, t("unsaved"), {
    history: true,
  });
  const busy = form.saving || form.pending !== null;
  const data = form.products;
  const store = (connectorId: string) =>
    connectorId === "google-play" ? s("googlePlay") : s("appStoreConnect");

  // Left (Leave, another tab): a save that answers afterwards says nothing.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function save() {
    if ((await form.save()) && alive.current)
      notify({ kind: "success", title: t("identity.saved") });
  }

  const columns: DataTableColumn<Product>[] = [
    {
      id: "app",
      label: t("identity.app"),
      role: "primary",
      cell: (product) => (
        <DataTableName
          icon={
            product.icon ? (
              // A workspace image from the API's own origin.
              <img
                src={product.icon.url}
                alt=""
                width={32}
                height={32}
                className="block size-8 rounded-small object-cover"
              />
            ) : (
              <Icon name="template" />
            )
          }
          title={product.name}
          description={product.apps
            .map((app) => `${app.name} · ${store(app.connectorId)}`)
            .join(" · ")}
        />
      ),
    },
    {
      id: "pricing",
      label: t("identity.pricing"),
      priority: "always",
      width: "fill",
      minWidth: 14,
      cell: (product) => (
        <Control label={t("identity.pricing")}>
          <Select
            aria-label={t("identity.pricingOf", { name: product.name })}
            value={form.choiceOf(product).pricing}
            disabled={busy || product.notEditable !== null}
            onValueChange={(value) =>
              form.choose(product, { pricing: value as StoreProductPricing })
            }
            options={[
              {
                value: "auto",
                label: product.hadProceeds
                  ? s("pricingAutoPaid")
                  : s("pricingAutoFree"),
              },
              { value: "paid", label: s("pricingPaid") },
              { value: "free", label: s("pricingFree") },
            ]}
          />
        </Control>
      ),
    },
    {
      id: "website",
      label: t("identity.website"),
      priority: "always",
      // Project names are the longer values: this column takes the spare
      // width too.
      width: "fill",
      minWidth: 14,
      cell: (product) => {
        const suggestion = form.suggestionFor(product);
        return data.websites.length || form.choiceOf(product).website ? (
          <Control label={t("identity.website")}>
            <WebsitePicker
              product={product}
              value={form.choiceOf(product).website}
              options={form.websites}
              known={form.websiteKnown(form.choiceOf(product).website)}
              disabled={busy || product.notEditable !== null}
              onChange={(website) => form.choose(product, { website })}
            />
            {suggestion ? (
              // After the control it fills.
              <span className="mt-2 flex flex-wrap items-center gap-2 text-[13px] leading-5 text-ink-muted">
                <span>
                  {t(
                    suggestion.by === "domain"
                      ? "identity.suggestedDomain"
                      : "identity.suggested",
                    { name: suggestion.name },
                  )}
                </span>
                <Button
                  variant="secondary"
                  size="small"
                  disabled={busy}
                  aria-label={s("websiteUseNamed", {
                    name: suggestion.name,
                    product: product.name,
                  })}
                  onClick={() =>
                    form.choose(product, { website: suggestion.value })
                  }
                >
                  {t("identity.useWebsite", { name: suggestion.name })}
                </Button>
              </span>
            ) : null}
          </Control>
        ) : (
          <span className="text-sm leading-5 text-ink-muted">
            {s("websiteNone")}
          </span>
        );
      },
    },
  ];

  const detail = (product: Product) => {
    const parts = [
      product.notEditable ? (
        <span key="not-editable">
          {apiErrorMessage(new ApiError(400, product.notEditable), locale)}
        </span>
      ) : null,
      !product.icon && product.iconSource ? (
        <span key="icon">
          <Button
            variant="secondary"
            size="small"
            loading={form.pending === "icon:" + product.productId}
            disabled={busy}
            onClick={() => void form.loadIcon(product)}
          >
            {form.pending === "icon:" + product.productId
              ? s("iconLoading")
              : s("useIcon")}
          </Button>
        </span>
      ) : null,
    ].filter(Boolean);
    return parts.length ? (
      <span className="flex flex-col items-start gap-2">{parts}</span>
    ) : null;
  };

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {leaveDialog}
      <BannerSlot note={note} />
      <p className="m-0 max-w-180 text-sm leading-5 text-ink-muted">
        {t("identity.description")}
      </p>
      {data.websites.length === 0 ? (
        // Without a Vercel source no website can be chosen: why it is
        // worth one, and where to add it.
        <p className="m-0 max-w-180 text-sm leading-5 text-ink">
          {t("identity.websiteConnect")}{" "}
          <Link
            href={sourcesHref(workspaceId)}
            className="rounded-small font-medium underline underline-offset-2 outline-none focus-visible:focus-ring"
          >
            {t("identity.connect")}
          </Link>
        </p>
      ) : null}
      {form.iconsMissing ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <p className="m-0 text-sm leading-5 text-ink">
            {s("iconsMissing", { count: form.iconsMissing })}
          </p>
          <Button
            variant="secondary"
            size="small"
            icon="refresh"
            loading={form.pending === "icons"}
            disabled={busy}
            onClick={() => void form.retryIcons()}
          >
            {form.pending === "icons" ? s("iconsRetrying") : s("iconsRetry")}
          </Button>
        </div>
      ) : null}
      <DataTable
        label={t("identity.table")}
        columns={columns}
        rows={form.rows}
        rowKey={(product) => product.productId}
        rowDetail={detail}
        locale={locale}
        empty={
          <p className="m-0 p-4 text-sm leading-5 text-ink-muted">
            {t("identity.empty")}
          </p>
        }
      />
      {form.error ? (
        <p role="alert" className="m-0 text-sm leading-5 text-bad">
          {form.error}
        </p>
      ) : null}
      <Actions>
        <Button
          icon="check"
          loading={form.saving}
          disabled={!form.dirty}
          {...(!form.dirty
            ? { disabledReason: t("identity.nothingReason") }
            : {})}
          onClick={() => void save()}
        >
          {form.saving ? t("identity.saving") : t("identity.save")}
        </Button>
      </Actions>
    </div>
  );
}

/**
 * A row's control, as wide as its cell gives it and no wider: its text
 * (a long choice) takes no width of its own (inline-size containment),
 * so a stacked row on a phone keeps the page's width and the choice is
 * cut instead, whole in the open list.
 */
function Control({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="w-full min-w-0 contain-inline-size">
      {/* The column's name over the control where the table stacks its
          rows and shows no header (the table's own --dt-stack switch);
          the control is named by its aria-label at every width. */}
      <span
        aria-hidden="true"
        className="mb-1 text-[13px] leading-5 font-medium text-ink [--install-label:var(--dt-stack)_block] [display:var(--install-label,none)]"
      >
        {label}
      </span>
      {children}
    </div>
  );
}

/** "No website" or one of the Vercel projects, searched. */
function WebsitePicker({
  product,
  value,
  options,
  known,
  disabled,
  onChange,
}: {
  product: Product;
  value: string;
  options: ReturnType<typeof useProductIdentity>["websites"];
  /** The chosen project is still listed. */
  known: boolean;
  disabled: boolean;
  onChange: (website: string) => void;
}) {
  const t = useT("installedPortfolio");
  const s = useT("storeTemplate");
  const [query, setQuery] = useState("");
  const folded = query.trim().toLocaleLowerCase();
  const NONE = "none";
  const shown = [
    { value: NONE, label: s("websiteNone") },
    ...options
      .filter(
        (option) =>
          !folded ||
          `${option.name} ${option.account}`
            .toLocaleLowerCase()
            .includes(folded),
      )
      .map((option) => ({
        value: option.value,
        label: option.name,
        description: option.account,
      })),
  ];
  return (
    <Combobox
      aria-label={t("identity.websiteOf", { name: product.name })}
      options={shown}
      value={value || NONE}
      onValueChange={(next) => onChange(!next || next === NONE ? "" : next)}
      search={{ value: query, onValueChange: setQuery }}
      searchLabel={t("identity.websiteSearch")}
      emptyLabel={t("identity.websiteEmpty")}
      labelOf={(chosen) =>
        chosen === NONE
          ? s("websiteNone")
          : (options.find((option) => option.value === chosen)?.name ??
            (known ? chosen : null))
      }
      unavailableLabel={s("websiteMissing")}
      disabled={disabled}
    />
  );
}
