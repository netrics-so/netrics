"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { CardOption, CardOptionGroup } from "@netrics/ui/components/card";
import { ColorField } from "@netrics/ui/components/color-field";
import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { Input } from "@netrics/ui/components/input";
import { RatioGlyph } from "@netrics/ui/components/ratio-glyph";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { SCREEN_FORMATS } from "@netrics/domain";

import { useConfirmation } from "@/components/confirm-dialog";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { formatRatio } from "@/components/studio-editor/format-attention";
import { workspacePath } from "@/lib/app-nav";
import { dashboardHref, type NewDashboardChoice } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { PREVIEW_FORMAT_ORDER } from "@/lib/studio-formats";

import { resourceKey, useCreateDashboard } from "./use-create-dashboard";

/*
 * The "New dashboard" flyout of the Dashboards list (spec "Create
 * dashboard"): `?new=blank|overview|brand` opens it with that choice.
 * In order: the name first (the one field Blank needs; it takes the
 * focus), then Start with (Blank, Overview, Brand), for Blank the screen
 * format and for the templates a line that they start in 16:9; the
 * Overview's sources (or Add source when there is none); the Brand's
 * app or site with its icon and accent. Create makes the
 * dashboard and opens it in the Studio. The work is useCreateDashboard's.
 *
 * Typed or chosen input is unsaved work: Cancel, Escape, Back, a link or
 * the palette ask before it is dropped (GuardedFlyout). A name error
 * shows at the name, a template that can no longer be built at the
 * template choice, any other failure as a banner at the top that takes
 * the focus; nothing is lost. Each opening starts a new form.
 */

const CHOICES: readonly NewDashboardChoice[] = ["blank", "overview", "brand"];

export type CreateDashboardFlyoutProps = {
  workspaceId: string;
  /** The active project, where the dashboard starts; null: none. */
  projectId: string | null;
  /** Its name, said under the title. */
  projectName: string | null;
  /** The opening choice (`?new=`); null: closed. */
  choice: NewDashboardChoice | null;
  onOpenChange: (open: boolean) => void;
};

export function CreateDashboardFlyout(props: CreateDashboardFlyoutProps) {
  const open = props.choice !== null;
  // Each opening is a new form: the flyout stays mounted while closed so
  // it can slide out, and starts over when it opens again.
  // How many times it opened (1 when the page loads with it open).
  const [opening, setOpening] = useState(open ? 1 : 0);
  const [initial, setInitial] = useState<NewDashboardChoice>(
    props.choice ?? "blank",
  );
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setOpening((n) => n + 1);
      setInitial(props.choice!);
    }
  }
  // Nothing before the first opening: the form reads its templates when
  // it mounts, which a page that never opens it does not need (nor may
  // a viewer).
  if (!open && opening === 0) return null;
  return (
    <CreateDashboardPanel
      key={opening}
      {...props}
      open={open}
      initial={initial}
    />
  );
}

function CreateDashboardPanel({
  workspaceId,
  projectId,
  projectName,
  open,
  initial,
  onOpenChange,
}: CreateDashboardFlyoutProps & {
  open: boolean;
  initial: NewDashboardChoice;
}) {
  const t = useT("createDashboard");
  const page = useT("dashboardsPage");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const confirm = useConfirmation();
  const formId = `${useId()}new-dashboard`;
  const create = useCreateDashboard({ workspaceId, projectId, initial });
  const asking = useRef(false);
  const banner = useRef<HTMLDivElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const { choice, templates } = create;
  // Made, and the way to it released (the navigation gave up, or the
  // page came back from the back/forward cache): the flyout says so and
  // offers the dashboard, never a second Create.
  const made =
    create.created !== null && !create.submitting ? create.created : null;
  const madeBanner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (made) madeBanner.current?.focus();
  }, [made]);

  // A failure takes the focus where it is told.
  useEffect(() => {
    if (create.error) banner.current?.focus();
  }, [create.error]);
  useEffect(() => {
    if (create.nameError) nameField.current?.focus();
  }, [create.nameError]);

  async function askToDiscard() {
    if (asking.current || create.submitting) return;
    asking.current = true;
    const discard = await confirm.ask({
      title: t("discardTitle"),
      text: t("discardText"),
      confirm: t("discard"),
      cancel: t("keepEditing"),
      destructive: true,
    });
    asking.current = false;
    if (discard) onOpenChange(false);
  }
  const requestClose = () =>
    create.submitting
      ? undefined
      : create.dirty
        ? void askToDiscard()
        : onOpenChange(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = await create.submit();
    // Clean already: on to the Studio, no question on the way.
    if (id) router.push(`${dashboardHref(workspaceId, id)}/studio`);
  }

  const addSource = (
    <Button variant="secondary" size="small" icon="plus" asChild>
      <Link href={workspacePath(workspaceId, "connections/new")}>
        {t("addSource")}
      </Link>
    </Button>
  );
  const sourcesState =
    templates.state === "loading" ? (
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <Spinner label={t("loadingSources")} />
        <span aria-hidden="true">{t("loadingSources")}</span>
      </div>
    ) : templates.state === "failed" ? (
      <Banner
        tone="error"
        title={t("loadFailed")}
        action={
          <Button
            variant="secondary"
            size="small"
            icon="refresh"
            onClick={create.retryTemplates}
          >
            {t("retry")}
          </Button>
        }
      >
        {templates.message}
      </Banner>
    ) : null;

  const accentDescription =
    create.accentState === "fromIcon"
      ? t("accentFromIcon", { ratio: create.accentRatio ?? "" })
      : create.accentState === "chosen"
        ? t(create.accentBelowAa ? "accentBelowAa" : "accentChosen", {
            ratio: create.accentRatio ?? "",
          })
        : create.accentState === "theme"
          ? t("themeAccent")
          : create.iconState === "loading"
            ? t("reasons.fetchingIcon")
            : create.readingColour
              ? t("reasons.readingColour")
              : undefined;

  return (
    <>
      <GuardedFlyout
        open={open}
        // Closed this way only when nothing is unsaved, or after Leave at
        // browser Back (GuardedFlyout): no second question.
        onOpenChange={(next) =>
          next || create.submitting ? undefined : onOpenChange(false)
        }
        title={page("newDashboard")}
        {...(projectName !== null
          ? { description: t("inProject", { project: projectName }) }
          : {})}
        icon={<Icon name="dashboard" size={18} />}
        closeLabel={common("close")}
        dirty={create.dirty}
        onDiscardRequest={() => void askToDiscard()}
        data-testid="create-dashboard-flyout"
        footer={
          made ? (
            <>
              <Button variant="secondary" onClick={() => onOpenChange(false)}>
                {common("close")}
              </Button>
              <Button asChild>
                <Link href={`${dashboardHref(workspaceId, made.id)}/studio`}>
                  {t("created.open", { name: made.name })}
                </Link>
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                disabled={create.submitting}
                onClick={requestClose}
              >
                {common("cancel")}
              </Button>
              <Button
                type="submit"
                form={formId}
                loading={create.submitting}
                disabled={create.busyReason !== null}
                {...(create.busyReason !== null
                  ? { disabledReason: create.busyReason }
                  : {})}
              >
                {t("create")}
              </Button>
            </>
          )
        }
      >
        {made ? (
          <Banner
            ref={madeBanner}
            tone="info"
            role="status"
            tabIndex={-1}
            title={t("created.title", { name: made.name })}
            className="outline-none focus-visible:focus-ring"
          >
            {t("created.text")}
          </Banner>
        ) : (
          <form
            id={formId}
            className="flex min-w-0 flex-col gap-6"
            onSubmit={(event) => void submit(event)}
            noValidate
          >
            {create.error ? (
              <Banner
                ref={banner}
                tone="error"
                role="alert"
                tabIndex={-1}
                title={t("failed")}
                className="outline-none focus-visible:focus-ring"
              >
                {create.error}
              </Banner>
            ) : null}

            <Field
              label={t("name")}
              {...(create.nameError ? { error: create.nameError } : {})}
            >
              <Input
                ref={nameField}
                name="name"
                autoComplete="off"
                maxLength={100}
                required={choice === "blank"}
                value={create.name}
                disabled={create.submitting}
                placeholder={t(`placeholders.${choice}`)}
                onChange={(event) => create.setName(event.target.value)}
              />
            </Field>

            <CardOptionGroup
              label={t("startWith")}
              value={choice}
              onValueChange={(next) =>
                create.setChoice(next as NewDashboardChoice)
              }
              disabled={create.submitting}
              columns={1}
              {...(choice === "overview" && create.templateError
                ? { error: create.templateError }
                : {})}
            >
              {CHOICES.map((entry) => (
                <CardOption
                  key={entry}
                  value={entry}
                  title={t(`choices.${entry}.title`)}
                  description={t(`choices.${entry}.description`)}
                  icon={
                    <Icon
                      name={
                        entry === "blank"
                          ? "plus"
                          : entry === "overview"
                            ? "activity"
                            : "palette"
                      }
                      size={20}
                    />
                  }
                />
              ))}
            </CardOptionGroup>

            {choice === "blank" ? (
              <CardOptionGroup
                label={t("format")}
                description={t("formatHelp")}
                value={create.format}
                onValueChange={(next) =>
                  create.setFormat(next as typeof create.format)
                }
                disabled={create.submitting}
                columns={2}
              >
                {PREVIEW_FORMAT_ORDER.map((entry) => {
                  const { width, height } = SCREEN_FORMATS[entry].reference;
                  return (
                    <CardOption
                      key={entry}
                      value={entry}
                      // The device first (people think in devices; the
                      // glyph shows the shape), the ratio under it; the
                      // name says both.
                      title={t(`formatNames.${entry}`)}
                      description={formatRatio(entry)}
                      aria-label={t("formatLabel", {
                        name: t(`formatNames.${entry}`),
                        ratio: formatRatio(entry),
                      })}
                      icon={<RatioGlyph aspectRatio={width / height} />}
                    />
                  );
                })}
              </CardOptionGroup>
            ) : (
              <p className="m-0 text-sm text-ink-muted">
                {t("templateFormat")}
              </p>
            )}

            {choice === "overview"
              ? (sourcesState ??
                (templates.state === "ready" &&
                templates.sources.length === 0 ? (
                  <Banner
                    tone="info"
                    title={t("overviewEmpty.title")}
                    action={addSource}
                  >
                    {t("overviewEmpty.text")}
                  </Banner>
                ) : templates.state === "ready" ? (
                  <p className="m-0 text-sm text-ink">
                    {t("overviewFrom", {
                      sources: new Intl.ListFormat(locale).format(
                        templates.sources,
                      ),
                    })}
                  </p>
                ) : null))
              : null}

            {choice === "brand"
              ? (sourcesState ??
                (templates.state === "ready" &&
                templates.resources.length === 0 ? (
                  <Banner
                    tone="info"
                    title={t("brandEmpty.title")}
                    action={addSource}
                  >
                    {t("brandEmpty.text")}
                  </Banner>
                ) : templates.state === "ready" ? (
                  <div className="flex min-w-0 items-start gap-4">
                    <BrandIcon
                      url={create.icon?.url ?? null}
                      loading={create.iconState === "loading"}
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-5">
                      <Field
                        label={t("appOrSite")}
                        {...(create.templateError
                          ? { error: create.templateError }
                          : create.iconMissing
                            ? { description: t("noIcon") }
                            : create.iconState === "slow"
                              ? { description: t("iconSlow") }
                              : {})}
                      >
                        <Combobox
                          value={create.target === "" ? null : create.target}
                          onValueChange={(next) => create.setTarget(next ?? "")}
                          options={templates.resources.map((entry) => ({
                            value: resourceKey(entry),
                            label: entry.name,
                            description: entry.connectionName,
                          }))}
                          placeholder={t("chooseApp")}
                          searchLabel={t("searchApps")}
                          emptyLabel={t("noAppMatches")}
                          unavailableLabel={t("appGone")}
                          disabled={create.submitting}
                        />
                      </Field>
                      {create.target !== "" ? (
                        <ColorField
                          label={t("accent")}
                          pickerLabel={t("pickAccent")}
                          invalidLabel={t("accentInvalid")}
                          value={create.accent}
                          onValueChange={create.setAccent}
                          text={create.accentText}
                          onTextChange={create.setAccentText}
                          disabled={
                            create.submitting || create.accentState === null
                          }
                          {...(create.accentState === "tooLow"
                            ? {
                                error: t("tooLowContrast", {
                                  ratio: create.accentRatio ?? "",
                                }),
                              }
                            : accentDescription
                              ? { description: accentDescription }
                              : {})}
                        />
                      ) : null}
                    </div>
                  </div>
                ) : null))
              : null}
          </form>
        )}
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}

/**
 * The chosen app's icon beside its fields: a quiet tile before one is
 * chosen, a placeholder while it is fetched. Decorative: the app's name
 * is in the field beside it.
 */
function BrandIcon({ url, loading }: { url: string | null; loading: boolean }) {
  if (loading) return <Skeleton className="size-16 shrink-0 rounded-card" />;
  if (url)
    return (
      // A workspace image from the API's own origin, 64 px.
      <img
        src={url}
        alt=""
        width={64}
        height={64}
        className="size-16 shrink-0 rounded-card border border-line-soft object-cover"
      />
    );
  return (
    <div
      aria-hidden="true"
      className="flex size-16 shrink-0 items-center justify-center rounded-card border border-dashed border-line text-ink-muted"
    >
      <Icon name="palette" size={20} />
    </div>
  );
}
