import type { Metadata } from "next";
import { can } from "@netrics/domain";
import { RouteNoAccess, RouteNotFound } from "@/components/page/route-states";
import { tabFromParam } from "@/components/page/tab-param";
import {
  ApiError,
  listStoreTemplateInstalls,
  readStoreTemplateOptions,
  readStoreTemplateProducts,
  readStoreTemplateScope,
} from "@/lib/api";
import {
  DEFAULT_INSTALL_TAB,
  INSTALL_TABS,
  dashboardHref,
  templatesHref,
} from "@/lib/build-links";
import { getT } from "@/lib/i18n/server";
import { requireMembership } from "@/lib/membership";
import {
  installUpdatePath,
  scopeNeedsUpdateFirst,
  updateAction,
} from "@/lib/store-updates";
import { installStatus } from "../../templates/install-rows";
import { InstallWizard } from "./install-wizard";
import {
  InstalledPage,
  type InstallNote,
  type InstallTabData,
  type ReadFailure,
} from "./installed/installed-page";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const editing = typeof (await searchParams).install === "string";
  const title = editing
    ? (await getT("storeTemplate"))("title")
    : (await getT("storeInstall"))("title");
  return { title: `${title} · netrics` };
}

/** A read that failed, as status and code (what a tab's error says). */
function failure(error: unknown): ReadFailure {
  return error instanceof ApiError
    ? { status: error.status, code: error.code }
    : { status: 503, code: "data_operation_failed" };
}
const settled = <T,>(read: Promise<T>) =>
  read.then(
    (value) => ({ value }),
    (error: unknown) => ({ error: failure(error) }),
  );

/**
 * The App Portfolio template: without a query its install wizard (plan
 * Task 22, install-wizard.tsx); with `?install=<requestId>` an installed
 * App Portfolio's page with the tabs Apps, Products and Identity
 * (`&tab=`, plan Task 24, installed/installed-page.tsx), which reads only
 * the shown tab's data.
 */
export default async function StoreTemplatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { workspaceId } = await params,
    query = await searchParams;
  const { forwarded, membership: workspace } =
    await requireMembership(workspaceId);
  const role = workspace.role;
  // ?install=<requestId>: an install's apps, products and identity
  // (data:edit and dashboards:create, like applying an update).
  const installId = typeof query.install === "string" ? query.install : null;
  if (installId) {
    if (!can(role, "dashboards:create") || !can(role, "data:edit"))
      return (
        <RouteNoAccess backHref={templatesHref(workspaceId)} role={role} />
      );
    const install = (
      await listStoreTemplateInstalls(forwarded, workspaceId)
    ).installs.find((entry) => entry.requestId === installId);
    if (!install)
      return <RouteNotFound backHref={templatesHref(workspaceId)} />;
    const tab = tabFromParam(query.tab, INSTALL_TABS, DEFAULT_INSTALL_TAB);
    // What holds the apps: a newer template version is reviewed first (as
    // the server requires; an update that only follows changed apps, #709,
    // leaves them editable), an update under way is finished first, and
    // an install without its baseline cannot change.
    const note: InstallNote =
      install.error !== null
        ? "unavailable"
        : scopeNeedsUpdateFirst(install)
          ? "updateFirst"
          : install.openUpdate
            ? "inProgress"
            : install.updateAvailable
              ? "appsFollow"
              : null;
    let data: InstallTabData;
    if (tab === "apps") {
      const [scope, options] = await Promise.all([
        settled(readStoreTemplateScope(forwarded, workspaceId, installId)),
        settled(readStoreTemplateOptions(forwarded, workspaceId)),
      ]);
      data = {
        tab,
        read:
          "error" in scope
            ? { error: scope.error }
            : "error" in options
              ? { error: options.error }
              : { scope: scope.value, options: options.value },
      };
    } else {
      // App identity failing (e.g. over the row limit) is this tab's
      // error alone: the Apps tab still works (removing the source that
      // causes it, for one).
      const products = await settled(
        readStoreTemplateProducts(forwarded, workspaceId, installId),
      );
      if (tab === "identity")
        data = {
          tab,
          read:
            "error" in products
              ? { error: products.error }
              : { products: products.value },
        };
      else {
        // Source names tell two stores' accounts apart; without them the
        // ids stand in.
        // A dashboard of one app keeps its links (the tab says so).
        const [options, scope] = await Promise.all([
          readStoreTemplateOptions(forwarded, workspaceId).catch(() => null),
          readStoreTemplateScope(forwarded, workspaceId, installId).catch(
            () => null,
          ),
        ]);
        data = {
          tab,
          read:
            "error" in products
              ? { error: products.error }
              : {
                  products: products.value,
                  fixedApp: !!scope?.appScope,
                  accounts: Object.fromEntries(
                    (options?.connections ?? []).map((connection) => [
                      connection.id,
                      connection.name,
                    ]),
                  ),
                },
        };
      }
    }
    const action = updateAction(install);
    const dashboard = install.dashboardIds[0];
    return (
      <InstalledPage
        workspaceId={workspaceId}
        install={{
          requestId: install.requestId,
          name: install.name,
          status: installStatus(install),
          updateAction: action,
          updateHref: action ? installUpdatePath(workspaceId, install) : null,
          dashboardHref: dashboard
            ? dashboardHref(workspaceId, dashboard)
            : null,
        }}
        note={note}
        data={data}
        canFixSources={can(role, "connections:update")}
      />
    );
  }
  // The install wizard: installing needs what the install endpoint checks.
  if (
    !can(role, "dashboards:create") ||
    !can(role, "data:edit") ||
    !can(role, "data:publish")
  )
    return <RouteNoAccess backHref={templatesHref(workspaceId)} role={role} />;
  // A read that fails is read again on the client, with Try again.
  const options = await readStoreTemplateOptions(forwarded, workspaceId).catch(
    () => null,
  );
  return (
    <InstallWizard
      workspaceId={workspaceId}
      options={options}
      preselectedConnectionId={
        typeof query.connection === "string" ? query.connection : null
      }
      projectId={workspace.activeProjectId}
      canAddSource={can(role, "connections:create")}
      canFixSources={can(role, "connections:update")}
    />
  );
}
