import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { SecretInput } from "@netrics/ui/components/secret-input";
import { Stepper, type StepState } from "@netrics/ui/components/stepper";
import { Textarea } from "@netrics/ui/components/textarea";
import { WizardFrame } from "@netrics/ui/components/wizard-frame";
import Link from "next/link";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import { WizardScrollBox } from "./wizard-examples";

/** The gallery's query, as the page receives it. */
export type GalleryQuery = Record<string, string | string[] | undefined>;

const STEPS = ["choose", "connect", "data", "done"] as const;

/** Without ?wizardStep= (or with one that is not 1 to 4): the form. */
const DEFAULT_STEP = 2;

/** Sample data: the datasets of step 3 and their row counts. */
const DATASETS = [
  ["charges", "48,200"],
  ["refunds", "1,310"],
  ["payouts", "420"],
  ["balance", "52,900"],
  ["customers", "9,800"],
  ["subscriptions", "3,150"],
  ["invoices", "21,400"],
  ["invoiceLines", "64,000"],
  ["products", "38"],
  ["prices", "112"],
  ["coupons", "24"],
  ["disputes", "17"],
  ["transfers", "260"],
  ["events", "310,000"],
] as const;

/** The step in the URL, 1 to 4. */
export function wizardStep(query: GalleryQuery): number {
  const raw = query.wizardStep;
  const step = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(step) && step >= 1 && step <= STEPS.length
    ? step
    : DEFAULT_STEP;
}

/**
 * The gallery's URL at `step`: every other parameter kept (?theme and
 * ?locale decide the look of the next request too).
 */
function stepHref(query: GalleryQuery, step: number | null): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === "wizardStep" || value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value])
      params.append(key, one);
  }
  if (step !== null) params.set("wizardStep", String(step));
  return `/gallery?${params.toString()}`;
}

/**
 * The wizard frame and Stepper as "Add source" uses them: four steps
 * (choose, connect, pick data, done), the step in the gallery's URL
 * (`?wizardStep=1` to `4`, 2 without one), so a step link, reload and the
 * browser's Back behave as in the app. In the gallery every step before
 * the current one counts as done; the app never lets `?step=` run ahead
 * of what is filled in. Step 2 is a form with "Save draft" at the
 * footer's start, step 3 a list longer than the box, so the footer
 * stays pinned while it scrolls. The box stands in for the shell's
 * scroll container. Journeys: e2e/shell-wizard.spec.ts.
 */
export async function WizardSection({ query }: { query: GalleryQuery }) {
  const t = await getT("gallery.wizard");
  const common = await getT("common");
  const step = wizardStep(query);
  const link = (to: number) => (
    <Link href={stepHref(query, to)} scroll={false} />
  );
  const state = (index: number): StepState =>
    index + 1 < step ? "done" : index + 1 === step ? "current" : "upcoming";

  const stepper = (
    <Stepper
      label={t("steps")}
      compactText={t("compact", { current: step, total: STEPS.length })}
      stateLabels={{ done: t("stateDone"), upcoming: t("stateUpcoming") }}
      steps={STEPS.map((id, index) => ({
        id,
        label: t(id),
        state: state(index),
        render: link(index + 1),
      }))}
      data-testid="gallery-wizard-stepper"
    />
  );

  const back =
    step > 1 ? (
      <Button variant="secondary" asChild>
        <Link href={stepHref(query, step - 1)} scroll={false}>
          {t("back")}
        </Link>
      </Button>
    ) : null;
  const next = (label: string) => (
    <Button asChild>
      <Link href={stepHref(query, step + 1)} scroll={false}>
        {label}
      </Link>
    </Button>
  );

  let content;
  let footer;
  let footerStart;
  if (step === 1) {
    content = (
      <Card title={t("chosenTitle")} description={t("chosenDescription")} />
    );
    footer = next(t("next"));
  } else if (step === 2) {
    content = (
      <form className="flex flex-col gap-4">
        <Field label={t("accountName")}>
          <Input defaultValue={t("accountNameValue")} />
        </Field>
        {/* The key as a connection form asks for it: masked, write-only,
            with its show/hide toggle (an invented test value). */}
        <Field label={t("apiKey")} description={t("apiKeyDescription")}>
          <SecretInput
            defaultValue={t("apiKeyValue")}
            revealLabel={common("showSecret", { label: t("apiKey") })}
          />
        </Field>
        <Field label={t("environment")}>
          <Input defaultValue={t("environmentValue")} />
        </Field>
        <Field label={t("notes")}>
          <Textarea defaultValue={t("notesValue")} rows={3} />
        </Field>
      </form>
    );
    footerStart = (
      <Button variant="ghost" data-testid="gallery-wizard-draft">
        {t("saveDraft")}
      </Button>
    );
    footer = (
      <>
        {back}
        {next(t("next"))}
      </>
    );
  } else if (step === 3) {
    content = (
      <Card title={t("dataTitle")} description={t("dataDescription")}>
        <div className="flex flex-col gap-3">
          {DATASETS.map(([id, rows]) => (
            <Checkbox
              key={id}
              label={t(`datasets.${id}`)}
              description={t("datasetDescription", { rows })}
              defaultChecked
            />
          ))}
        </div>
      </Card>
    );
    footer = (
      <>
        {back}
        {next(t("finish"))}
      </>
    );
  } else {
    content = (
      <Card title={t("doneTitle")} description={t("doneDescription")}>
        <KeyValueList
          items={[
            { id: "source", term: t("source"), value: t("sourceValue") },
            {
              id: "datasets",
              term: t("datasetCount"),
              value: t("datasetCountValue"),
            },
            { id: "sync", term: t("firstSync"), value: t("firstSyncValue") },
          ]}
        />
      </Card>
    );
    footer = (
      <Button variant="secondary" asChild>
        <Link href={stepHref(query, 1)} scroll={false}>
          {t("another")}
        </Link>
      </Button>
    );
  }

  return (
    <GallerySection name="wizard" heading={t("heading")}>
      <GalleryGroup label={t("example")}>
        <WizardScrollBox step={step}>
          <WizardFrame
            title={t("title")}
            description={t("description")}
            back={
              <Button variant="ghost" size="small" icon="chevron-left" asChild>
                <Link href={stepHref(query, null)} scroll={false}>
                  {t("cancel")}
                </Link>
              </Button>
            }
            stepper={stepper}
            footer={footer}
            footerStart={footerStart}
            step={step}
            data-testid="gallery-wizard-frame"
            data-step={step}
          >
            {content}
          </WizardFrame>
        </WizardScrollBox>
      </GalleryGroup>
    </GallerySection>
  );
}
