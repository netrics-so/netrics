"use client";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { InlineMessage } from "@netrics/ui/components/inline-message";
import { Input } from "@netrics/ui/components/input";
import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { Select } from "@netrics/ui/components/select";
import { TextLink } from "@netrics/ui/components/text-link";
import { focusables } from "@netrics/ui/lib/focusable";
import { useEffect, useRef, type ReactNode } from "react";

import { modelHref, type BoundMeasure } from "@/lib/compare-measure";
import { useLocale, useT } from "@/lib/i18n/client";

import { useListWords } from "../../shared/use-option-list";
import {
  offersPin,
  useCompareMeasureBound,
  useCompareMeasureSave,
  type CompareMeasureBoundInput,
  type CompareMeasureSaveInput,
  type SaveFlow,
} from "./use-compare-measure";

/*
 * "Save as measure" and the measure binding of a compare widget (#508;
 * spec "Per type", the compare row; rebuilt on the package). The author
 * sees what would be created (or why not), creates the generated
 * preparation and a draft model, publishes the model in Data & measures
 * (the existing flow, `data:publish`), and binds the widget to it as a
 * normal widget edit, which can be undone. The views take their state as
 * props; the hooks (`use-compare-measure.ts`) hold it, unchanged.
 */

export interface CompareMeasureSaveViewProps {
  flow: SaveFlow;
  name: string;
  /** Whether the author may create and publish models (data:publish). */
  canPublish: boolean;
  workspaceId: string;
  /** The published model a draft became, when it is published. */
  published: { modelName: string } | null;
  /** Currencies to pin for compare_currency_unpinned; null: loading. */
  currencies: string[] | null;
  /** Why the currencies could not load; null when they did or are loading. */
  currencyError?: string | null;
  onReloadCurrencies?: () => void;
  pin: string;
  onName: (name: string) => void;
  onPreview: (currency: string | null) => void;
  onPin: (currency: string) => void;
  onCreate: () => void;
  onBack: () => void;
  /** Forgets a compiled draft, to start again (another name or currency). */
  onStartOver?: () => void;
  onCheckAgain: () => void;
  onBind: () => void;
}

/** A line that names a step's result ("Draft model … created"). */
function Headline({
  children,
  role,
}: {
  children: ReactNode;
  role?: "status";
}) {
  return (
    <p className="m-0 text-sm leading-5 font-[560] text-ink" role={role}>
      {children}
    </p>
  );
}

/** The "Save as measure" section of an unbound compare widget. */
export function CompareMeasureSaveView(props: CompareMeasureSaveViewProps) {
  const t = useT("studio.compareMeasure");
  const fields = useT("studio.fields.compare");
  const { flow } = props;
  // A step that replaces the focused button (Preview → the list, Create →
  // the draft, Back → the name) would drop the focus to the page: it moves
  // to the new step's first control instead.
  const body = useRef<HTMLDivElement>(null);
  const focusedWithin = useRef(false);
  const step = `${flow.step}:${props.published ? 1 : 0}`;
  useEffect(() => {
    const active = document.activeElement;
    if (!focusedWithin.current) return;
    if (active && active !== document.body && body.current?.contains(active))
      return;
    if (active && active !== document.body) {
      focusedWithin.current = false;
      return;
    }
    focusables(body.current)[0]?.focus();
  }, [step]);
  const section = (children: ReactNode) => (
    <InspectorSection title={fields("saveTitle")} description={t("intro")}>
      <div
        ref={body}
        className="flex min-w-0 flex-col gap-4"
        onFocus={() => {
          focusedWithin.current = true;
        }}
        onBlur={(event) => {
          const next = event.relatedTarget as Node | null;
          if (next) {
            if (!body.current?.contains(next)) focusedWithin.current = false;
            return;
          }
          // To no element: the person pressed on the page outside any
          // control (the control is still there, the window has the focus
          // and nothing took it), so a later step leaves the focus alone.
          // A control the step replaced (Chrome blurs it as it goes), or
          // the window losing the focus, keeps it. Read once the removal
          // is done.
          const left = event.target;
          queueMicrotask(() => {
            const active = document.activeElement;
            if (
              left.isConnected &&
              document.hasFocus() &&
              (!active || active === document.body)
            )
              focusedWithin.current = false;
          });
        }}
      >
        {children}
      </div>
    </InspectorSection>
  );
  if (flow.step === "draft") {
    if (props.published)
      return section(
        <>
          <Headline role="status">
            {t("publishedTitle", { name: props.published.modelName })}
          </Headline>
          <InlineMessage tone="muted">{t("publishedHelp")}</InlineMessage>
          <Actions>
            <Button size="small" onClick={props.onBind}>
              {t("bind")}
            </Button>
            <Button
              size="small"
              variant="secondary"
              onClick={props.onStartOver}
            >
              {t("startOver")}
            </Button>
          </Actions>
          <InlineMessage tone="muted">{t("startOverHelp")}</InlineMessage>
        </>,
      );
    return section(
      <>
        <Headline role="status">
          {t("draftTitle", { name: flow.saved.name })}
        </Headline>
        {props.canPublish ? (
          <>
            <InlineMessage tone="muted">{t("draftHelp")}</InlineMessage>
            <Actions>
              <Button size="small" icon="external-link" asChild>
                <a
                  href={modelHref(props.workspaceId, flow.saved.modelId)}
                  target="_blank"
                  rel="noopener"
                >
                  {t("openModel")}
                </a>
              </Button>
              <Button
                size="small"
                variant="secondary"
                onClick={props.onCheckAgain}
              >
                {t("checkAgain")}
              </Button>
              <Button
                size="small"
                variant="secondary"
                onClick={props.onStartOver}
              >
                {t("startOver")}
              </Button>
            </Actions>
            <InlineMessage tone="muted">{t("startOverHelp")}</InlineMessage>
            {flow.stillDraft ? (
              <InlineMessage tone="muted" live="status">
                {t("stillDraft")}
              </InlineMessage>
            ) : null}
          </>
        ) : (
          // A note on the step, not a live line (role="note").
          <div role="note">
            <InlineMessage tone="muted">
              {t("publishBlocked", { name: flow.saved.name })}
            </InlineMessage>
          </div>
        )}
      </>,
    );
  }
  if (!props.canPublish)
    return section(
      <div>
        <Button
          size="small"
          variant="secondary"
          disabled
          disabledReason={fields("noPublish")}
        >
          {t("preview")}
        </Button>
      </div>,
    );
  if (flow.step === "preview")
    return section(<PreviewList {...props} flow={flow} />);
  const busy = flow.step === "checking";
  const unnamed = props.name.trim() === "";
  return section(
    <>
      <Field label={t("nameLabel")} description={t("nameHelp")}>
        <Input
          maxLength={100}
          value={props.name}
          readOnly={busy}
          onChange={(event) => props.onName(event.target.value)}
        />
      </Field>
      {flow.step === "refused" ? (
        <Refusal {...props} flow={flow} />
      ) : flow.step === "failed" ? (
        <InlineMessage tone="bad" live="alert">
          {t("refusals.other", { message: flow.message })}
        </InlineMessage>
      ) : null}
      {flow.step === "refused" && offersPin(flow) ? null : (
        <div>
          <Button
            size="small"
            variant="secondary"
            loading={busy}
            disabled={unnamed}
            {...(unnamed ? { disabledReason: fields("nameFirst") } : {})}
            onClick={() =>
              props.onPreview(flow.step === "refused" ? flow.currency : null)
            }
          >
            {busy ? t("previewing") : t("preview")}
          </Button>
        </div>
      )}
    </>,
  );
}

/** What creating would make, before anything is made. */
function PreviewList(
  props: CompareMeasureSaveViewProps & {
    flow: Extract<SaveFlow, { step: "preview" }>;
  },
) {
  const t = useT("studio.compareMeasure");
  const locale = useLocale();
  const { preview, creating = false } = props.flow;
  const names = new Intl.ListFormat(locale, { type: "conjunction" }).format(
    [
      preview.measures.numerator,
      preview.measures.denominator,
      preview.measures.ratio,
      preview.measures.previous,
      preview.measures.change,
    ].map((measure) => measure.name),
  );
  return (
    <>
      <Headline>{t("willCreate")}</Headline>
      <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm leading-5 text-ink">
        <li>
          {t("preparationLine", {
            name: preview.preparation.name,
            steps: preview.preparation.steps.length,
          })}
        </li>
        <li>{t("modelLine", { name: preview.model.name })}</li>
        <li>{t("measuresLine", { names })}</li>
      </ul>
      <InlineMessage tone="muted">{t("allPeriods")}</InlineMessage>
      {preview.currency ? (
        <InlineMessage tone="muted">
          {t("pinnedNote", { currency: preview.currency })}
        </InlineMessage>
      ) : null}
      <Actions>
        <Button size="small" loading={creating} onClick={props.onCreate}>
          {creating ? t("creating") : t("create")}
        </Button>
        {creating ? null : (
          <Button size="small" variant="secondary" onClick={props.onBack}>
            {t("back")}
          </Button>
        )}
      </Actions>
    </>
  );
}

/** Why the server refused, and for an amount the currency to count. */
function Refusal(
  props: CompareMeasureSaveViewProps & {
    flow: Extract<SaveFlow, { step: "refused" }>;
  },
) {
  const t = useT("studio.compareMeasure");
  const fields = useT("studio.fields.compare");
  const words = useListWords();
  const { code } = props.flow;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* The refusal and its reason, one alert in the error's look. */}
      <InlineMessage tone="bad" live="alert">
        {t("refusedTitle")}: {t(`refusals.${code}`)}
      </InlineMessage>
      {offersPin(props.flow) ? (
        props.currencyError ? (
          // The currencies could not be read: the picker says so, with
          // its retry.
          <Field label={t("pinLabel")}>
            <Select
              options={[]}
              value={null}
              onValueChange={props.onPin}
              loadError={{
                // With the API's reason, as the note said it before.
                label: words("currencies", {}, props.currencyError).failed,
                retryLabel: words("currencies").retry,
                onRetry: () => props.onReloadCurrencies?.(),
              }}
            />
          </Field>
        ) : props.currencies === null ? (
          <InlineMessage tone="muted" live="status">
            {t("pinLoading")}
          </InlineMessage>
        ) : props.currencies.length === 0 ? (
          <InlineMessage tone="muted">{t("pinNone")}</InlineMessage>
        ) : (
          <>
            <Field label={t("pinLabel")}>
              <Select
                options={props.currencies.map((currency) => ({
                  value: currency,
                  label: currency,
                }))}
                value={props.pin === "" ? null : props.pin}
                onValueChange={props.onPin}
              />
            </Field>
            <div>
              <Button
                size="small"
                variant="secondary"
                disabled={props.pin === ""}
                {...(props.pin === ""
                  ? { disabledReason: fields("pinFirst") }
                  : {})}
                onClick={() => props.onPreview(props.pin)}
              >
                {t("retry", { currency: props.pin })}
              </Button>
            </div>
          </>
        )
      ) : null}
    </div>
  );
}

/** Holds the flow of an unbound compare widget's "Save as measure". */
export function CompareMeasureSave(props: CompareMeasureSaveInput) {
  return <CompareMeasureSaveView {...useCompareMeasureSave(props)} />;
}

export interface CompareMeasureBoundViewProps {
  workspaceId: string;
  modelId: string;
  bound: BoundMeasure;
  /** The reading's typed error, worded; null when it reads. */
  error: string | null;
  /** The inline definition kept next to the binding. */
  kept: { numerator: string; denominator: string };
  onUnbind: () => void;
}

/** A bound compare widget: which measure, its errors, and the way back. */
export function CompareMeasureBoundView(props: CompareMeasureBoundViewProps) {
  const t = useT("studio.compareMeasure");
  const fields = useT("studio.fields.compare");
  const { bound } = props;
  const problem =
    bound.kind === "unpublished"
      ? t("errors.unpublished")
      : bound.kind === "removed"
        ? t("errors.measureRemoved")
        : null;
  // The reading's own error is the specific one; the catalog's is a guess
  // while the reading loads.
  const message = props.error ?? problem;
  const href = modelHref(props.workspaceId, props.modelId);
  return (
    <InspectorSection title={fields("boundTitle")}>
      {bound.kind === "unpublished" ? null : (
        <p className="m-0 text-sm leading-5 text-ink">
          {t.rich("boundAs", {
            measure: <strong key="measure">{bound.measureName}</strong>,
            model: (
              <TextLink key="model" href={href} target="_blank" rel="noopener">
                {bound.modelName}
              </TextLink>
            ),
          })}
        </p>
      )}
      {message ? (
        <InlineMessage tone="bad" live="alert">
          {message}
        </InlineMessage>
      ) : null}
      {bound.kind === "unpublished" ? (
        <p className="m-0 text-sm leading-5">
          <TextLink href={href} target="_blank" rel="noopener">
            {t("openBoundModel")}
          </TextLink>
        </p>
      ) : null}
      <InlineMessage tone="muted">{t("boundHelp")}</InlineMessage>
      <InlineMessage tone="muted">
        {t("keptDefinition", {
          numerator: props.kept.numerator,
          denominator: props.kept.denominator,
        })}
      </InlineMessage>
      <div>
        <Button size="small" variant="secondary" onClick={props.onUnbind}>
          {t("unbind")}
        </Button>
      </div>
      <InlineMessage tone="muted">{t("unbindHelp")}</InlineMessage>
    </InspectorSection>
  );
}

/** Reads the bound widget's measures (the canvas's too) for its errors. */
export function CompareMeasureBound(props: CompareMeasureBoundInput) {
  return <CompareMeasureBoundView {...useCompareMeasureBound(props)} />;
}
