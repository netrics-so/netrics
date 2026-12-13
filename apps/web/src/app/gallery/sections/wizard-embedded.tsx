import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Stepper, type StepState } from "@netrics/ui/components/stepper";
import { WizardFrame } from "@netrics/ui/components/wizard-frame";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import { WizardScrollBox } from "./wizard-examples";

const STEPS = [
  "basics",
  "login",
  "request",
  "response",
  "paging",
  "review",
] as const;

/** The current step of the example (fixed: the gallery shows one state). */
const CURRENT = 3;

/**
 * A wizard inside a page that has its own header (plan Task 21: a saved
 * custom API's Builder tab): the page's PageHeader names it, so the
 * WizardFrame has no title, back link or description of its own, and the
 * page keeps one <h1>. Its six steps use `stepperWidth="full"`: the
 * Stepper spans the frame so every name shows whole, while the step stays
 * in its 720 px column. The box stands in for the shell's scroll
 * container, so the footer pins to its bottom.
 */
export async function WizardEmbeddedSection() {
  const t = await getT("gallery.wizardEmbedded");
  const state = (index: number): StepState =>
    index + 1 < CURRENT
      ? "done"
      : index + 1 === CURRENT
        ? "current"
        : "upcoming";
  return (
    <GallerySection name="wizard-embedded" heading={t("heading")}>
      <GalleryGroup label={t("example")}>
        <WizardScrollBox
          step={CURRENT}
          testId="gallery-wizard-embedded-container"
        >
          <div className="flex min-w-0 flex-col gap-6">
            <PageHeader
              title={t("pageTitle")}
              description={t("pageDescription")}
            />
            <WizardFrame
              stepperWidth="full"
              stepper={
                <Stepper
                  label={t("steps")}
                  compactText={t("compact", {
                    current: CURRENT,
                    total: STEPS.length,
                  })}
                  stateLabels={{
                    done: t("stateDone"),
                    upcoming: t("stateUpcoming"),
                  }}
                  steps={STEPS.map((id, index) => ({
                    id,
                    label: t(id),
                    state: state(index),
                    ...(state(index) === "done"
                      ? { render: <a href="#gallery-wizard-embedded" /> }
                      : {}),
                  }))}
                />
              }
              footer={
                <>
                  <Button variant="secondary">{t("back")}</Button>
                  <Button>{t("next")}</Button>
                </>
              }
              data-testid="gallery-wizard-embedded-frame"
            >
              <Card>
                <Field label={t("path")} description={t("pathDescription")}>
                  <Input defaultValue={t("pathValue")} />
                </Field>
              </Card>
            </WizardFrame>
          </div>
        </WizardScrollBox>
      </GalleryGroup>
    </GallerySection>
  );
}
