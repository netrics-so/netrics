"use client";

import type { DeveloperProducts } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Breadcrumb, PageHeader } from "@netrics/ui/components/page-header";
import { Section } from "@netrics/ui/components/section";
import { Spinner } from "@netrics/ui/components/spinner";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";
import Link from "next/link";
import {
  useMemo,
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { useFlyoutParam } from "@/components/page/use-flyout-param";
import { useFocusAfterRemoval } from "@/components/page/use-focus-after-removal";
import { useUrlState } from "@/components/page/use-url-state";
import { ShallowLink } from "@/components/page/shallow-link";
import { developerProductHref, templatesHref } from "@/lib/build-links";
import {
  activeForm,
  storeApps,
  type Product,
  type Source,
} from "@/lib/developer-products";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";

import { ProductFlyout } from "./product-flyout";
import { PublishModal } from "./publish-modal";
import { RenameFlyout } from "./rename-flyout";
import {
  needsDecision,
  useProducts,
  type StatusRow,
  type StoreInstallRef,
} from "./use-products";

/*
 * A Developer Portfolio's products (spec "A Developer Portfolio's
 * products"): the list page of one install.
 *
 * - Header: the way back to Templates, the install's name, the count,
 *   "Add product".
 * - At most one Banner: the installs whose dashboard update a change left
 *   for a decision on its own page, each with the link to it (one install
 *   named with its button; several counted, each a link).
 * - The table: Product (primary; an archived project says so), then one
 *   column per source with the resource linked to it ("None" where
 *   nothing is), the third source on giving way first on narrow screens.
 *   A row is the link to its Change flyout, as Goals and Screens open
 *   theirs (an archived product's flyout is read-only); its menu has
 *   Change, Rename and Unlink (danger, asked first).
 * - "Last change": every install the last change touched, each row
 *   saying where its own step is the moment it finishes (#1282).
 * - The flyouts are URL state: `?product=new|<projectId>` adds or
 *   changes, `?rename=<projectId>` renames. A value that is no product
 *   (unlinked meanwhile, archived, typed by hand) opens nothing and is
 *   told once.
 * - The one publish question, once a change prepared updates.
 */

export type ProductsPermissions = {
  /** Add, change and unlink (data:edit, data:publish, dashboards:create). */
  change: boolean;
  changeReason: string | null;
  /** projects:rename. */
  rename: boolean;
  renameReason: string | null;
  /** projects:create: a product can be a new project. */
  createProject: boolean;
  /** dashboards:update and devices:manage: publishing switches screens. */
  swap: boolean;
};

const TABLE = "products-table";

/** The columns: the product, then one per source. */
function useColumns(sources: readonly Source[]): DataTableColumn<Product>[] {
  const t = useT("developerProducts");
  const connectors = useT("developerTemplate");
  return useMemo(
    () => [
      {
        id: "product",
        label: t("product"),
        role: "primary",
        priority: "always",
        cell: (product) => (
          <DataTableName
            title={product.name}
            {...(product.archived ? { description: t("archived") } : {})}
          />
        ),
        sortValue: (product) => product.name,
      },
      ...sources.map((source, at): DataTableColumn<Product> => {
        const names = (product: Product) =>
          product.resources
            .filter(
              (entry) => entry.source.connectionId === source.connectionId,
            )
            .map(({ resource }) => resource.name)
            .join(", ");
        return {
          id: `source:${source.connectionId}`,
          label: t("sourceColumn", {
            connector: connectors(`connectors.${source.connectorId}`),
            source: source.name,
          }),
          ...(at >= 2 ? { priority: "low" as const } : {}),
          truncate: (product) => names(product) || t("noResource"),
          cell: (product) =>
            names(product) || (
              <span className="text-ink-muted">{t("noResource")}</span>
            ),
        };
      }),
    ],
    [t, connectors, sources],
  );
}

/** The table on its own: rows, the empty state, the row menus. */
export function ProductsTable({
  products,
  sources,
  empty,
  rowLink,
  rowMenu,
  rowMenuLabel,
}: {
  products: readonly Product[];
  sources: readonly Source[];
  empty: ReactNode;
  /** The row's link: its Change flyout (URL state, build-links). */
  rowLink: (product: Product, content: ReactNode) => ReactElement;
  rowMenu: (product: Product) => ReactNode;
  rowMenuLabel: (product: Product) => string;
}) {
  const t = useT("developerProducts");
  const locale = useLocale();
  const columns = useColumns(sources);
  return (
    <DataTable<Product>
      label={t("tableLabel")}
      data-testid={TABLE}
      columns={columns}
      rows={[...products]}
      rowKey={(product) => product.projectId}
      locale={locale}
      rowLink={rowLink}
      rowMenu={rowMenu}
      rowMenuLabel={rowMenuLabel}
      empty={empty}
    />
  );
}

/** The row link of the product `projectId` (its own data attribute). */
function rowLinkOf(projectId: string): HTMLElement | null {
  return (
    [
      ...document.querySelectorAll<HTMLElement>(
        `[data-product-id="${CSS.escape(projectId)}"]`,
      ),
    ].find((link) => link.getAttribute("aria-hidden") !== "true") ?? null
  );
}

const STATE_TONES = {
  working: "neutral",
  upToDate: "ok",
  ready: "neutral",
  onScreens: "ok",
  published: "ok",
  needsYou: "warning",
  failed: "error",
} as const satisfies Record<string, StatusTone>;

type RowWords = {
  state: keyof typeof STATE_TONES;
  lines: string[];
};

/** What a row of "Last change" says: its state and its sentences. */
export function rowWords(
  row: StatusRow,
  declined: boolean,
  t: WebTranslator<"developerProducts.lastChange">,
): RowWords {
  const lines: string[] = [];
  if (row.store?.kind === "failed")
    return {
      state: "failed",
      lines: [t("storeFailed", { message: row.store.message })],
    };
  if (row.store?.kind === "linked")
    lines.push(
      row.store.product
        ? t("store", { product: row.store.product })
        : t("storeUnlinked"),
    );
  const { update, finish } = row;
  if (update === null) return { state: "upToDate", lines };
  if (update === "preparing")
    return { state: "working", lines: [...lines, t("preparing")] };
  if (update.kind === "upToDate")
    return { state: "upToDate", lines: [...lines, t("upToDate")] };
  const reason = (code: string) =>
    code === "decisions"
      ? t("decisions")
      : code === "drafts"
        ? t("drafts")
        : // Refused while other updates ran: the update page tries again.
          code === "version_conflict"
          ? t("conflict")
          : t("stopped");
  if (update.kind === "review")
    return { state: "needsYou", lines: [...lines, reason(update.reason)] };
  if (finish === "publishing")
    return { state: "working", lines: [...lines, t("publishing")] };
  if (finish === null)
    return {
      state: needsDecision(row, declined) ? "needsYou" : "ready",
      lines: [...lines, t("ready")],
    };
  if (finish.kind === "review")
    return { state: "needsYou", lines: [...lines, reason(finish.reason)] };
  return finish.swapped
    ? { state: "onScreens", lines: [...lines, t("onScreens")] }
    : { state: "published", lines: [...lines, t("copyReady")] };
}

/**
 * "Last change": one line per install, each a list item named by the
 * install, with its state chip and what happened. A polite live region:
 * each line is read as its own step ends.
 */
function LastChange({
  rows,
  declined,
  canClear,
  onClear,
  focusRef,
}: {
  rows: readonly StatusRow[];
  declined: boolean;
  canClear: boolean;
  onClear: () => void;
  focusRef: RefObject<HTMLUListElement | null>;
}) {
  const t = useT("developerProducts.lastChange");
  return (
    <Section
      title={t("title")}
      description={t("description")}
      data-testid="products-last-change"
      actions={
        canClear ? (
          <Button variant="ghost" size="small" onClick={onClear}>
            {t("clear")}
          </Button>
        ) : (
          <Spinner label={t("state.working")} />
        )
      }
    >
      <ul
        ref={focusRef}
        tabIndex={-1}
        aria-live="polite"
        className="m-0 flex list-none flex-col gap-3 p-0 outline-none"
      >
        {rows.map((row) => {
          const words = rowWords(row, declined, t);
          return (
            <li key={row.key} className="flex min-w-0 flex-col gap-1">
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-ink break-words">
                  {row.install}
                </span>
                <StatusChip tone={STATE_TONES[words.state]}>
                  {t(`state.${words.state}`)}
                </StatusChip>
              </span>
              {words.lines.map((line) => (
                <span key={line} className="text-ink-muted">
                  {line}
                </span>
              ))}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function ProductsList({
  workspaceId,
  install,
  initial,
  storeInstalls,
  can,
}: {
  workspaceId: string;
  install: { requestId: string; name: string };
  initial: DeveloperProducts;
  /** The workspace's App Portfolio installs. */
  storeInstalls: readonly StoreInstallRef[];
  can: ProductsPermissions;
}) {
  const t = useT("developerProducts");
  const decision = useT("developerProducts.decision");
  const common = useT("common");
  const confirm = useConfirmation();
  const { shallow } = useUrlState();
  const products = useProducts({
    workspaceId,
    requestId: install.requestId,
    name: install.name,
    initial,
    storeInstalls,
    canSwap: can.swap,
  });
  const { outcome } = products;
  const statusList = useRef<HTMLUListElement>(null);
  // A change runs on in the App Portfolio after its own write: leaving
  // asks while it runs, so its outcome is not missed unasked.
  const leaveDialog = useLeaveGuard(products.saving, t("leaveRunning"), {
    history: true,
  });

  // Every product's row opens its flyout (an archived one read-only: it
  // can only be unlinked); only one that is not archived is renamed.
  const known = useMemo(
    () =>
      new Map(products.products.map((product) => [product.projectId, product])),
    [products.products],
  );
  const editable = useMemo(
    () =>
      new Map(
        products.products
          .filter((product) => !product.archived)
          .map((product) => [product.projectId, product]),
      ),
    [products.products],
  );
  const flyout = useFlyoutParam("product", {
    valid: (value) => (value === "new" ? can.change : known.has(value)),
    invalidNotice: t("productGone"),
  });
  const renaming = useFlyoutParam("rename", {
    valid: (value) => can.rename && editable.has(value),
    invalidNotice: t("productGone"),
  });
  // The open form, or none once its product is gone (activeForm).
  const form = activeForm(
    flyout.value === null
      ? null
      : flyout.value === "new"
        ? { kind: "add" as const }
        : { kind: "edit" as const, projectId: flyout.value },
    products.products,
  );
  const target =
    form === null
      ? null
      : form.kind === "add"
        ? ("new" as const)
        : (known.get(form.projectId) ?? null);
  const renamed =
    renaming.value === null ? null : (editable.get(renaming.value) ?? null);

  // After an unlink: the next row's link, the one before, or Add product.
  const moveFocusAfter = useFocusAfterRemoval(
    products.products,
    (product) => product.projectId,
    (next) => {
      const link = next ? rowLinkOf(next) : null;
      return (
        link ??
        [...document.querySelectorAll<HTMLElement>("[data-products-add]")].find(
          (button) => !button.closest("[inert]"),
        ) ??
        null
      );
    },
  );

  const unlinking = useRef(false);
  async function unlink(product: Product) {
    if (unlinking.current || products.saving || !can.change) return;
    unlinking.current = true;
    try {
      const sure = await confirm.ask({
        title: t("unlinkTitle", { name: product.name }),
        // What it removes in the App Portfolio too, when it does.
        text:
          storeInstalls.length && storeApps(product.resources).length
            ? `${t("unlinkText")} ${t("unlinkStores")}`
            : t("unlinkText"),
        confirm: t("unlinkConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) return;
      const shown = products.products.map((entry) => entry.projectId);
      const at = shown.indexOf(product.projectId);
      const next = shown[at + 1] ?? shown[at - 1] ?? null;
      if (await products.unlink(product.projectId))
        moveFocusAfter(product.projectId, next);
    } finally {
      unlinking.current = false;
    }
  }

  const busyReason = products.saving ? t("busyReason") : null;
  const addReason = !can.change ? can.changeReason : busyReason;
  const add = (
    <Button
      icon="plus"
      data-products-add=""
      disabled={addReason !== null}
      {...(addReason ? { disabledReason: addReason } : {})}
      onClick={() => flyout.open("new")}
    >
      {t("add")}
    </Button>
  );

  function rowMenu(product: Product): ReactNode {
    const changeReason = !can.change
      ? can.changeReason
      : product.archived
        ? t("archivedReason")
        : busyReason;
    const renameReason = !can.rename
      ? can.renameReason
      : product.archived
        ? t("archivedReason")
        : busyReason;
    const unlinkReason = !can.change ? can.changeReason : busyReason;
    return (
      <>
        <DropdownMenuItem
          icon="plug"
          disabled={changeReason !== null}
          {...(changeReason ? { disabledReason: changeReason } : {})}
          onClick={() => flyout.open(product.projectId)}
        >
          {t("change")}
        </DropdownMenuItem>
        <DropdownMenuItem
          icon="pencil"
          disabled={renameReason !== null}
          {...(renameReason ? { disabledReason: renameReason } : {})}
          onClick={() => renaming.open(product.projectId)}
        >
          {t("rename")}
        </DropdownMenuItem>
        <DropdownMenuItem
          icon="trash"
          tone="danger"
          disabled={unlinkReason !== null}
          {...(unlinkReason ? { disabledReason: unlinkReason } : {})}
          onClick={() => void unlink(product)}
        >
          {t("unlink")}
        </DropdownMenuItem>
      </>
    );
  }

  const waiting = outcome?.needsDecision ?? [];
  const declined = !products.asking && !products.saving;

  return (
    <>
      <PageHeader
        breadcrumb={
          <Breadcrumb
            label={t("breadcrumbLabel")}
            items={[
              <Link key="templates" href={templatesHref(workspaceId)}>
                {t("templates")}
              </Link>,
            ]}
          />
        }
        title={install.name}
        // Without products the empty state says so: no second line here.
        {...(products.products.length
          ? {
              description: t("description", {
                count: products.products.length,
              }),
            }
          : {})}
        primaryAction={add}
      />
      {waiting.length === 1 ? (
        <Banner
          tone="warning"
          title={decision("one", { install: waiting[0]!.name })}
          data-testid="products-decision"
          action={
            <Button variant="secondary" size="small" asChild>
              {/* Named by its own words (the title names the install):
                  a visible label must be part of the name (axe). */}
              <Link href={waiting[0]!.href}>{decision("open")}</Link>
            </Button>
          }
        />
      ) : waiting.length > 1 ? (
        <Banner
          tone="warning"
          title={decision("several", { count: waiting.length })}
          data-testid="products-decision"
        >
          <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
            {waiting.map((entry) => (
              <li key={entry.requestId}>
                <Link
                  href={entry.href}
                  className="rounded-small font-medium underline underline-offset-2 outline-none focus-visible:focus-ring"
                >
                  {decision("openOf", { install: entry.name })}
                </Link>
              </li>
            ))}
          </ul>
        </Banner>
      ) : null}
      <ProductsTable
        products={products.products}
        sources={products.sources}
        rowLink={(product, content) => (
          <ShallowLink
            href={developerProductHref(
              workspaceId,
              install.requestId,
              product.projectId,
            )}
            data-product-id={product.projectId}
          >
            {content}
          </ShallowLink>
        )}
        rowMenu={rowMenu}
        rowMenuLabel={(product) => t("menuLabel", { name: product.name })}
        empty={
          <EmptyState
            icon="folder"
            title={t("emptyTitle")}
            description={t("emptyDescription")}
            action={add}
          />
        }
      />
      {products.rows.length ? (
        <LastChange
          rows={products.rows}
          declined={declined}
          canClear={!products.saving}
          onClear={products.dismissOutcome}
          focusRef={statusList}
        />
      ) : null}
      <ProductFlyout
        read={products.read}
        target={target}
        hasStoreInstalls={storeInstalls.length > 0}
        canCreateProject={can.createProject}
        busy={products.saving}
        onSave={products.save}
        onReload={products.reload}
        onOpenChange={(open) => {
          if (!open) flyout.close();
        }}
        // Clean already: the parameter goes in place (never a step back
        // after a save).
        onSaved={() => shallow({ product: null }, "replace")}
      />
      <RenameFlyout
        product={renamed}
        busy={products.saving}
        onRename={products.rename}
        onReload={products.reload}
        onOpenChange={(open) => {
          if (!open) renaming.close();
        }}
        onSaved={() => shallow({ rename: null }, "replace")}
      />
      <PublishModal
        open={products.asking && (outcome?.ready.length ?? 0) > 0}
        installs={outcome?.ready ?? []}
        publishing={products.saving}
        canSwap={can.swap}
        returnFocusTo={statusList}
        onPublish={() => void products.publish()}
        onOpenChange={(open) => {
          if (!open) products.decline();
        }}
      />
      {confirm.dialog}
      {leaveDialog}
    </>
  );
}

/** The page while it loads: the header's place and the table's skeleton. */
export function ProductsSkeleton() {
  const t = useT("developerProducts");
  const columns = useColumns([]);
  return (
    <DataTable<Product>
      label={t("tableLabel")}
      columns={columns}
      rows={[]}
      rowKey={(product) => product.projectId}
      rowMenu={() => null}
      rowMenuLabel={() => ""}
      loading
      loadingRows={3}
      empty={null}
    />
  );
}
