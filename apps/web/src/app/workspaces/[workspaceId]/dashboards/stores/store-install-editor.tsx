"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type {
  StoreTemplateOptions,
  StoreTemplateProducts,
  StoreTemplateScope,
} from "@netrics/contracts";
import { useLeaveGuard } from "@/components/studio-editor/use-leave-guard";
import { useT } from "@/lib/i18n/client";
import { storeUpdatePath } from "@/lib/store-updates";
import {
  StoreProductIdentity,
  StoreProductIdentityUnavailable,
  type IdentityGuard,
} from "./store-product-identity";
import { StoreProductLinks } from "./store-product-links";
import { StoreTemplateForm } from "./store-template-form";

/**
 * Edit mode of an install: its app scope, its product links (#783) and its
 * app identity, which share one unsaved-changes guard (applying the scope
 * saves or discards unsaved identity choices first, #708), and one leave
 * guard: leaving with either or both unsaved asks once (#723). Linking
 * waits while the identity has unsaved choices, since it reads the
 * products again.
 */
export function StoreInstallEditor({
  workspaceId,
  install,
  options,
  products,
}: {
  workspaceId: string;
  install: { requestId: string; name: string; scope: StoreTemplateScope };
  options: StoreTemplateOptions;
  /**
   * The app identity, or why it could not be read: the scope editor works
   * either way.
   */
  products:
    | { value: StoreTemplateProducts }
    | { error: { status: number; code: string } };
}) {
  const t = useT("storeTemplate"),
    router = useRouter();
  const guard = useRef<IdentityGuard | null>(null),
    [applying, setApplying] = useState(false),
    [scopeUnsaved, setScopeUnsaved] = useState(false),
    [identityUnsaved, setIdentityUnsaved] = useState(false),
    [linking, setLinking] = useState(false),
    [current, setCurrent] = useState(products),
    // The identity starts again from the products a link answered.
    [revision, setRevision] = useState(0);
  const leaveDialog = useLeaveGuard(
    scopeUnsaved || identityUnsaved,
    t("unsaved"),
  );
  const accounts = new Map(
    options.connections.map((connection) => [connection.id, connection.name]),
  );
  return (
    <>
      <StoreTemplateForm
        workspaceId={workspaceId}
        install={install}
        initialOptions={options}
        identityGuard={guard}
        onApplying={setApplying}
        onUnsaved={setScopeUnsaved}
      />
      {"value" in current ? (
        <div className="store-template-form">
          <StoreProductLinks
            workspaceId={workspaceId}
            requestId={install.requestId}
            products={current.value}
            accounts={accounts}
            fixedApp={install.scope.appScope !== null}
            blocked={
              applying
                ? t("linksApplying")
                : identityUnsaved
                  ? t("linksIdentityUnsaved")
                  : null
            }
            updatePath={storeUpdatePath(workspaceId, install.requestId)}
            onPending={setLinking}
            onLinked={(value) => {
              setCurrent({ value });
              setRevision((count) => count + 1);
              // The page says the app slides follow after an update.
              router.refresh();
            }}
          />
        </div>
      ) : null}
      <div className="store-template-form">
        {"value" in current ? (
          <StoreProductIdentity
            key={revision}
            workspaceId={workspaceId}
            requestId={install.requestId}
            initial={current.value}
            guard={guard}
            // Locked while a link saves: it remounts with the products after.
            locked={applying || linking}
            onUnsaved={setIdentityUnsaved}
          />
        ) : (
          <StoreProductIdentityUnavailable error={current.error} />
        )}
      </div>
      {leaveDialog}
    </>
  );
}
