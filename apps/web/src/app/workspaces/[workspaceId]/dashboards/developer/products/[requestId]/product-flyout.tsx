"use client";

import type { DeveloperProducts } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Heading } from "@netrics/ui/components/heading";
import { Icon } from "@netrics/ui/components/icon";
import { Input } from "@netrics/ui/components/input";
import { RadioGroup } from "@netrics/ui/components/radio-group";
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
import {
  CURRENT_MEMBERS,
  formSelection,
  productChange,
  productsOf,
  storeApps,
  type Product,
  type Resource,
} from "@/lib/developer-products";
import { useLocale, useT } from "@/lib/i18n/client";
import { productSuggestions, type SuggestedBy } from "@/lib/product-links";
import { randomUuid } from "@/lib/uuid";

import type { ProductChange } from "./use-products";

/*
 * The product flyout (spec "A Developer Portfolio's products"): add a
 * product (`?product=new`) or change one (`?product=<projectId>`), as URL
 * state of the products page. It stays mounted while the page shows, so
 * it slides in and out and its GuardedFlyout keeps the work it holds;
 * each opening starts a new draft.
 *
 * Fields in the old form's order: the project (a new name, or a project
 * of the workspace no product uses yet; adding only), then per source a
 * Combobox with the suggested resource first (by website domain, then by
 * name, #987), "None", and the rest, each resource of another product
 * saying where it is now; a product's several members of one source
 * stay as they are until that source is changed. Last, whether its apps
 * become one product in the App Portfolio too.
 *
 * Saving links them (the Developer Portfolio's write, awaited here) and
 * leaves the App Portfolio and the dashboard updates to the page. A
 * write refused because the products changed since they were read (409
 * developer_links_stale) is the save conflict (useSaveConflict): the
 * choice stays, "Load theirs" reads the products again and starts the
 * draft anew, "Save mine anyway" sends the same choice on the products
 * as they are now.
 */

/** The Combobox value of "None" (an empty value reads as no choice). */
const NONE = "__none";

const isStale = (failure: unknown) =>
  failure instanceof ApiError && failure.code === "developer_links_stale";

type Draft = {
  mode: "new" | "existing";
  name: string;
  existing: string | null;
  /** The sources touched, with their pick ("" for none). */
  picks: ReadonlyMap<string, string>;
  alsoStores: boolean;
};

export function ProductFlyout({
  read,
  target,
  hasStoreInstalls,
  canCreateProject,
  busy,
  onSave,
  onReload,
  onOpenChange,
  onSaved,
}: {
  read: DeveloperProducts;
  /** "new", the product being changed, or null while closed. */
  target: "new" | Product | null;
  /** The workspace has App Portfolio installs. */
  hasStoreInstalls: boolean;
  canCreateProject: boolean;
  /** A change or publish runs: Save waits. */
  busy: boolean;
  onSave: (
    change: ProductChange,
    options?: { reread?: boolean },
  ) => Promise<void>;
  onReload: () => Promise<void>;
  onOpenChange: (open: boolean) => void;
  /** Saved: the page closes the flyout (clean already). */
  onSaved: () => void;
}) {
  const t = useT("developerProducts");
  const f = useT("developerProducts.flyout");
  const connectors = useT("developerTemplate");
  const common = useT("common");
  const locale = useLocale();
  const confirm = useConfirmation();
  const formId = `${useId()}product`;
  const open = target !== null;

  // Each opening (and "Load theirs") is a new draft; the last product
  // stays in sight while the flyout closes.
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  const [shown, setShown] = useState<"new" | Product>(target ?? "new");
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession((count) => count + 1);
  }
  if (target !== null && target !== shown) setShown(target);
  const editing =
    (target ?? shown) === "new" ? null : ((target ?? shown) as Product);

  const linked = new Set(productsOf(read).map((product) => product.projectId));
  const free = read.projects.filter((project) => !linked.has(project.id));
  const fresh = (): Draft => ({
    mode: canCreateProject || !free.length ? "new" : "existing",
    name: "",
    existing: free[0]?.id ?? null,
    picks: new Map(),
    alsoStores: true,
  });
  const draftKey = `${session}|${editing?.projectId ?? "new"}`;
  const [draft, setDraft] = useState<{ key: string; value: Draft }>(() => ({
    key: draftKey,
    value: fresh(),
  }));
  // Ids chosen once per draft, so a retry after a lost answer makes the
  // same project and the same App Portfolio products, never a second.
  const ids = useRef<{
    key: string;
    project: string;
    store: Map<string, string>;
  } | null>(null);
  if (draft.key !== draftKey) setDraft({ key: draftKey, value: fresh() });
  if (ids.current?.key !== draftKey)
    ids.current = { key: draftKey, project: randomUuid(), store: new Map() };
  const value = draft.key === draftKey ? draft.value : fresh();
  const change = (patch: Partial<Draft>) =>
    setDraft((current) => ({
      key: current.key,
      value: { ...current.value, ...patch },
    }));

  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasKey, setWasKey] = useState(draftKey);
  if (wasKey !== draftKey) {
    setWasKey(draftKey);
    setError(null);
  }

  const projectName = editing
    ? editing.name
    : value.mode === "new"
      ? value.name.trim()
      : (read.projects.find((project) => project.id === value.existing)?.name ??
        "");
  const projectId = editing
    ? editing.projectId
    : value.mode === "new"
      ? ids.current.project
      : (value.existing ?? "");
  const chosen = new Map<string, Resource | null>(
    [...value.picks].map(([connectionId, resourceId]) => [
      connectionId,
      read.sources
        .find((source) => source.connectionId === connectionId)
        ?.resources.find((resource) => resource.id === resourceId) ?? null,
    ]),
  );
  // Suggestions only when adding: a product being changed keeps what the
  // owner leaves alone.
  const suggestions = editing
    ? new Map<string, { resource: Resource; by: SuggestedBy }>()
    : productSuggestions(
        projectName,
        read.sources.map((source) => ({
          id: source.connectionId,
          // A resource of another product is no suggestion.
          resources: source.resources.filter(
            (resource) =>
              resource.projectId === null || resource.projectId === projectId,
          ),
        })),
        chosen,
        locale,
      );
  const selection = formSelection({
    read,
    editing,
    picks: value.picks,
    suggestions,
  });
  const projectOf = new Map(read.projects.map((p) => [p.id, p.name]));
  const nameTaken =
    !editing &&
    value.mode === "new" &&
    projectName !== "" &&
    read.projects.some(
      (project) =>
        project.name.trim().toLocaleLowerCase(locale) ===
        projectName.toLocaleLowerCase(locale),
    );
  // An archived project's product is shown, not changed: it can only be
  // unlinked (its row menu).
  const readOnly = editing?.archived === true;
  const dirty = readOnly
    ? false
    : editing
      ? value.picks.size > 0
      : value.name.trim() !== "" ||
        value.picks.size > 0 ||
        value.mode !== fresh().mode ||
        !value.alsoStores;

  const reason = busy
    ? t("busyReason")
    : !editing && value.mode === "new" && !canCreateProject
      ? f("cannotCreate")
      : projectName === ""
        ? f("nameMissing")
        : nameTaken
          ? f("projectTaken")
          : editing
            ? value.picks.size === 0
              ? f("nothingChanged")
              : null
            : selection.resources.length === 0
              ? f("nothingChosen")
              : null;

  /** The change this draft makes, on the products as read then. */
  function changeOf(): ProductChange {
    const appsBefore = editing ? storeApps(editing.resources) : [];
    const apps = storeApps(selection.resources);
    const websiteOf = (
      resources: readonly {
        source: { connectorId: string; connectionId: string };
        resource: { id: string };
      }[],
    ) => {
      const entry = resources.find(
        ({ source }) => source.connectorId === "vercel",
      );
      return entry
        ? {
            connectionId: entry.source.connectionId,
            projectId: entry.resource.id,
          }
        : null;
    };
    const store = ids.current!.store;
    const create =
      !editing && value.mode === "new"
        ? { projectId, name: projectName }
        : undefined;
    const picked = selection.chosen;
    return {
      build: (from) => {
        const delta = productChange(from, projectId, picked);
        return {
          request: { ...(create ? { create } : {}), ...delta },
          // Projects the change takes resources from, and this one's
          // when changing it: their slides may go.
          removed: [
            ...new Set([
              ...delta.link.flatMap((entry) =>
                entry.from ? [entry.from] : [],
              ),
              ...delta.unlink.map((entry) => entry.projectId),
            ]),
          ],
        };
      },
      store:
        hasStoreInstalls &&
        value.alsoStores &&
        (apps.length || appsBefore.length)
          ? {
              kind: "product",
              before: appsBefore,
              after: apps,
              name: projectName,
              productId: (install) => {
                let id = store.get(install);
                if (!id) {
                  id = `product:${randomUuid()}`;
                  store.set(install, id);
                }
                return id;
              },
              websiteBefore: editing ? websiteOf(editing.resources) : null,
              website: websiteOf(selection.resources),
            }
          : null,
      done: t("notice.saved"),
    };
  }

  const conflict = useSaveConflict({
    key: draftKey,
    isConflict: isStale,
    isGone: goneBy("developer_template_not_found"),
    errorText: (failure) => apiErrorMessage(failure, locale),
    overwrite: async (signal) => {
      await onSave(changeOf(), { reread: true });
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
    if (readOnly || reason !== null || sending) return;
    setSending(true);
    setError(null);
    try {
      const result = await conflict.guard(() => onSave(changeOf()));
      if (result.status === "done") onSaved();
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setSending(false);
    }
  }

  const pick = (connectionId: string, next: string) =>
    setDraft((current) => {
      const picks = new Map(current.value.picks);
      // Back to its members as they are: untouched again.
      if (next === CURRENT_MEMBERS) picks.delete(connectionId);
      else picks.set(connectionId, next === NONE ? "" : next);
      return { key: current.key, value: { ...current.value, picks } };
    });
  const why = (by: SuggestedBy) =>
    by === "domain" ? f("suggestedDomain") : f("suggestedName");
  const modes = [
    ...(canCreateProject ? [{ value: "new", label: f("projectNew") }] : []),
    ...(free.length
      ? [{ value: "existing", label: f("projectExisting") }]
      : []),
  ];

  return (
    <>
      <GuardedFlyout
        open={open}
        // Closed this way only when nothing is unsaved, or after Leave at
        // browser Back (GuardedFlyout): no second question.
        onOpenChange={(next) =>
          next || sending ? undefined : onOpenChange(false)
        }
        title={editing ? f("editTitle", { name: editing.name }) : f("addTitle")}
        description={
          readOnly
            ? t("archivedReason")
            : editing
              ? f("editDescription")
              : f("addDescription")
        }
        icon={<Icon name="folder" size={18} />}
        closeLabel={common("close")}
        dirty={dirty}
        onDiscardRequest={() => void askToDiscard()}
        data-testid="product-flyout"
        footer={
          readOnly ? (
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {common("close")}
            </Button>
          ) : (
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
                {editing ? f("saveChanges") : f("save")}
              </Button>
            </>
          )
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
          {editing ? null : (
            <div className="flex min-w-0 flex-col gap-4">
              {modes.length > 1 ? (
                <RadioGroup
                  label={f("project")}
                  options={modes}
                  value={value.mode}
                  disabled={sending}
                  onValueChange={(mode) =>
                    change({ mode: mode === "existing" ? "existing" : "new" })
                  }
                />
              ) : null}
              {value.mode === "new" ? (
                <Field
                  label={f("projectName")}
                  {...(nameTaken ? { error: f("projectTaken") } : {})}
                >
                  <Input
                    value={value.name}
                    maxLength={100}
                    disabled={sending}
                    onChange={(event) => change({ name: event.target.value })}
                  />
                </Field>
              ) : (
                <Field label={f("projectPick")}>
                  <Combobox
                    value={value.existing}
                    onValueChange={(existing) => change({ existing })}
                    options={free.map((project) => ({
                      value: project.id,
                      label: project.name,
                    }))}
                    searchLabel={f("projectSearch")}
                    emptyLabel={f("projectNone")}
                    disabled={sending}
                  />
                </Field>
              )}
            </div>
          )}
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              <Heading level={3}>{f("resources")}</Heading>
              <p className="m-0 text-ink-muted">{f("resourcesHelp")}</p>
            </div>
            {read.sources.map((source) => {
              const suggestion = value.picks.has(source.connectionId)
                ? undefined
                : suggestions.get(source.connectionId);
              const current = selection.value.get(source.connectionId) ?? "";
              const members = editing
                ? editing.resources.filter(
                    (entry) =>
                      entry.source.connectionId === source.connectionId,
                  )
                : [];
              const optionOf = (resource: Resource): ComboboxOption => {
                const elsewhere =
                  resource.projectId && resource.projectId !== projectId
                    ? f("resourceIn", {
                        project: projectOf.get(resource.projectId) ?? "",
                      })
                    : suggestion?.resource.id === resource.id
                      ? why(suggestion.by)
                      : undefined;
                return {
                  value: resource.id,
                  label: resource.name,
                  ...(elsewhere ? { description: elsewhere } : {}),
                };
              };
              const first = suggestion?.resource;
              const options: ComboboxOption[] = [
                ...(members.length > 1
                  ? [
                      {
                        value: CURRENT_MEMBERS,
                        label: f("currentMembers", {
                          names: members
                            .map(({ resource }) => resource.name)
                            .join(", "),
                        }),
                      },
                    ]
                  : []),
                ...(first ? [optionOf(first)] : []),
                { value: NONE, label: t("noResource") },
                ...source.resources
                  .filter((resource) => resource.id !== first?.id)
                  .map(optionOf),
              ];
              return (
                <Field
                  key={source.connectionId}
                  label={t("sourceColumn", {
                    connector: connectors(`connectors.${source.connectorId}`),
                    source: source.name,
                  })}
                  {...(suggestion && current === suggestion.resource.id
                    ? { description: why(suggestion.by) }
                    : {})}
                >
                  <Combobox
                    value={current === "" ? NONE : current}
                    onValueChange={(next) => pick(source.connectionId, next)}
                    options={options}
                    searchLabel={f("resourceSearch")}
                    emptyLabel={f("resourceNone")}
                    disabled={sending}
                    readOnly={readOnly}
                  />
                </Field>
              );
            })}
          </div>
          {!readOnly &&
          hasStoreInstalls &&
          (storeApps(selection.resources).length ||
            (editing && storeApps(editing.resources).length)) ? (
            <Checkbox
              label={f("alsoStores")}
              checked={value.alsoStores}
              disabled={sending}
              onCheckedChange={(alsoStores) => change({ alsoStores })}
            />
          ) : null}
          {readOnly ? null : (
            <p className="m-0 text-ink-muted">{f("saveHelp")}</p>
          )}
        </form>
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}
