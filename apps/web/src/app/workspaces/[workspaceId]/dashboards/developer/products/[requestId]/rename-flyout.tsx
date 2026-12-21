"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { Input } from "@netrics/ui/components/input";
import { useId, useRef, useState, type FormEvent } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import {
  goneBy,
  kept,
  SAVED,
  useSaveConflict,
} from "@/components/data/editor/use-save-conflict";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { ApiError, apiErrorMessage } from "@/lib/api";
import type { Product } from "@/lib/developer-products";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * Rename a product (`?rename=<projectId>`; spec: "a small flyout with one
 * field"): the workspace project, its slide and, where its apps are
 * linked, the App Portfolio product. Like the product flyout it stays
 * mounted, starts a new draft at each opening, and meets a write refused
 * because the products changed (409 developer_links_stale) with the save
 * conflict's choice: "Save mine anyway" renames from the name the project
 * has now.
 */

const isStale = (failure: unknown) =>
  failure instanceof ApiError && failure.code === "developer_links_stale";

export function RenameFlyout({
  product,
  busy,
  onRename,
  onReload,
  onOpenChange,
  onSaved,
}: {
  /** The product renamed; null while closed. */
  product: Product | null;
  busy: boolean;
  onRename: (
    projectId: string,
    name: string,
    options?: { reread?: boolean },
  ) => Promise<void>;
  onReload: () => Promise<void>;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const t = useT("developerProducts");
  const r = useT("developerProducts.renameFlyout");
  const common = useT("common");
  const locale = useLocale();
  const confirm = useConfirmation();
  const formId = `${useId()}rename`;
  const open = product !== null;

  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  const [shown, setShown] = useState<Product | null>(product);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession((count) => count + 1);
  }
  if (product !== null && product !== shown) setShown(product);
  const current = product ?? shown;
  const key = `${session}|${current?.projectId ?? ""}`;
  const [draft, setDraft] = useState({ key, name: current?.name ?? "" });
  if (draft.key !== key) setDraft({ key, name: current?.name ?? "" });
  const name = draft.key === key ? draft.name : (current?.name ?? "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState(key);
  if (errorKey !== key) {
    setErrorKey(key);
    setError(null);
  }

  const next = name.trim();
  const dirty = current !== null && next !== current.name.trim();
  const reason = busy
    ? t("busyReason")
    : next === ""
      ? r("nameMissing")
      : !dirty
        ? r("nameSame")
        : null;

  const conflict = useSaveConflict({
    key,
    isConflict: isStale,
    isGone: goneBy("developer_template_not_found"),
    errorText: (failure) => apiErrorMessage(failure, locale),
    overwrite: async (signal) => {
      if (!current) return kept();
      await onRename(current.projectId, next, { reread: true });
      if (signal.aborted) return kept();
      onSaved();
      return SAVED;
    },
    load: async (signal) => {
      await onReload();
      if (!signal.aborted) setSession((count) => count + 1);
    },
    leave: { label: common("close"), onLeave: () => requestClose() },
  });

  const asking = useRef(false);
  async function askToDiscard() {
    if (asking.current || sending) return;
    asking.current = true;
    const discard = await confirm.ask({
      title: t("discardTitle"),
      text: t("discardText"),
      confirm: t("discard"),
      cancel: t("keepEditing"),
      destructive: true,
    });
    asking.current = false;
    if (!discard) return;
    conflict.dismiss();
    onOpenChange(false);
  }
  const requestClose = () =>
    sending ? undefined : dirty ? void askToDiscard() : onOpenChange(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current || reason !== null || sending) return;
    setSending(true);
    setError(null);
    try {
      const result = await conflict.guard(() =>
        onRename(current.projectId, next),
      );
      if (result.status === "done") onSaved();
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <GuardedFlyout
        open={open}
        onOpenChange={(value) =>
          value || sending ? undefined : onOpenChange(false)
        }
        title={r("title", { name: current?.name ?? "" })}
        description={r("description")}
        icon={<Icon name="pencil" size={18} />}
        closeLabel={common("close")}
        dirty={dirty}
        onDiscardRequest={() => void askToDiscard()}
        data-testid="rename-flyout"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={sending}
              onClick={requestClose}
            >
              {common("cancel")}
            </Button>
            <Button
              type="submit"
              form={formId}
              loading={sending}
              disabled={reason !== null}
              {...(reason !== null ? { disabledReason: reason } : {})}
            >
              {r("save")}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          className="flex min-w-0 flex-col gap-5"
          onSubmit={(event) => void submit(event)}
          noValidate
        >
          {conflict.banner}
          {error ? <Banner tone="error" role="alert" title={error} /> : null}
          <Field label={r("name")}>
            <Input
              value={name}
              maxLength={100}
              disabled={sending}
              onChange={(event) => setDraft({ key, name: event.target.value })}
            />
          </Field>
        </form>
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}
