import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@netrics/domain";
import { RouteNoAccess } from "@/components/page/route-states";
import {
  ApiError,
  listStoreTemplateInstalls,
  readStoreTemplateOptions,
  readStoreTemplateProducts,
  readStoreTemplateScope,
} from "@/lib/api";
import { templatesHref } from "@/lib/build-links";
import { getT } from "@/lib/i18n/server";
import { requireMembership } from "@/lib/membership";
import { scopeNeedsUpdateFirst, storeUpdatePath } from "@/lib/store-updates";
import { InstallWizard } from "./install-wizard";
import { StoreInstallEditor } from "./store-install-editor";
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
/**
 * The App Portfolio template: without a query its install wizard (plan
 * Task 22, install-wizard.tsx); with `?install=<requestId>` an install's
 * editor (until plan Task 24 rebuilds it as the installed page's tabs).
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
  // ?install=<requestId>: change the connections and app scope of an
  // install (data:edit and dashboards:create, like applying an update).
  const installId = typeof query.install === "string" ? query.install : null;
  if (installId) {
    const t = await getT("storeTemplate");
    const allowed =
      can(workspace.role, "dashboards:create") &&
      can(workspace.role, "data:edit");
    const install = allowed
      ? (await listStoreTemplateInstalls(forwarded, workspaceId)).installs.find(
          (entry) => entry.requestId === installId,
        )
      : undefined;
    if (allowed && !install) notFound();
    // A newer template version is reviewed first, as the server requires.
    // An update that only follows changed apps (#709) leaves them editable.
    const versionUpdate = !!install && scopeNeedsUpdateFirst(install);
    const [scope, options, products] =
      install && install.error === null && !versionUpdate
        ? await Promise.all([
            readStoreTemplateScope(forwarded, workspaceId, installId),
            readStoreTemplateOptions(forwarded, workspaceId),
            // App identity failing (e.g. over the row limit) must not take
            // the scope editor with it: the section explains it in place.
            readStoreTemplateProducts(forwarded, workspaceId, installId).then(
              (value) => ({ value }),
              (error: unknown) => ({
                error:
                  error instanceof ApiError
                    ? { status: error.status, code: error.code }
                    : { status: 503, code: "data_operation_failed" },
              }),
            ),
          ])
        : [null, null, null];
    return (
      <div className="area-page store-template-page">
        <header className="page-header">
          <div>
            <h1>{t("editTitle", { name: install?.name ?? "" })}</h1>
            <p className="page-meta">{t("editSubtitle")}</p>
          </div>
          <Link href={`/workspaces/${workspaceId}/dashboards`}>
            {t("back")}
          </Link>
        </header>
        {!allowed ? (
          <p className="notice">{t("editRoleCannot")}</p>
        ) : versionUpdate ? (
          <p className="notice">
            {t("editUpdateFirst")}{" "}
            <Link href={storeUpdatePath(workspaceId, installId)}>
              {t("editOpenUpdate")}
            </Link>
          </p>
        ) : install && scope && options && products ? (
          <>
            {install.updateAvailable ? (
              <p className="notice">
                {t("appSlidesUpdate")}{" "}
                <Link href={storeUpdatePath(workspaceId, installId)}>
                  {t("editOpenUpdate")}
                </Link>
              </p>
            ) : null}
            <StoreInstallEditor
              workspaceId={workspaceId}
              install={{ requestId: installId, name: install.name, scope }}
              options={options}
              products={products}
            />
          </>
        ) : (
          <p className="notice">{t("editUnavailable")}</p>
        )}
      </div>
    );
  }
  // The install wizard: installing needs what the install endpoint checks.
  const role = workspace.role;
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
