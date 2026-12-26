import { Field } from "@netrics/ui/components/field";
import { Heading } from "@netrics/ui/components/heading";
import { Textarea } from "@netrics/ui/components/textarea";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import {
  IssueListActionExample,
  IssueListRevealExample,
} from "./form-steps-examples";

/** A JSON body with one line longer than any screen. */
const LONG_BODY = `{
  "kind": "ItemsQuery",
  "filter": "${"0123456789abcdef".repeat(14)}",
  "page": { "offset": 0, "limit": 50 }
}`;

/**
 * The parts of a form step (plan Task 22, the custom API builder's
 * steps): the step's Heading (level 2) and a part's (level 3), a code
 * Textarea whose long line scrolls inside it, the same holding invalid
 * JSON with its error, and "Before you continue" (IssueList) whose items
 * link to their fields: one without a field, and one whose field sits in
 * a closed part that following the item opens (onReveal).
 */
export async function FormStepsSection() {
  const t = await getT("gallery.formSteps");
  return (
    <GallerySection name="form-steps" heading={t("heading")}>
      <GalleryGroup label={t("headings")}>
        <div className="flex min-w-0 flex-col gap-2">
          <Heading>{t("stepTitle")}</Heading>
          <Heading level={3}>{t("partTitle")}</Heading>
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("code")}>
        <div className="flex max-w-180 min-w-0 flex-col gap-5">
          <Field label={t("bodyLabel")} description={t("bodyDescription")}>
            <Textarea
              id="gallery-form-steps-body"
              code
              rows={6}
              defaultValue={LONG_BODY}
            />
          </Field>
          <Field label={t("bodyLabel")} error={t("bodyError")}>
            <Textarea
              id="gallery-form-steps-invalid"
              code
              rows={3}
              defaultValue={'{ "kind": "ItemsQuery", "page": '}
            />
          </Field>
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("issues")}>
        <div className="flex max-w-180 min-w-0 flex-col gap-5">
          <IssueListActionExample
            title={t("before")}
            items={[
              {
                id: "body",
                label: t("bodyError"),
                target: "gallery-form-steps-invalid",
              },
              { id: "other", label: t("otherIssue") },
            ]}
            held={{
              id: "held",
              label: t("heldIssue"),
              action: t("discardText"),
              name: t("discardTextName"),
            }}
          />
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("reveal")}>
        <IssueListRevealExample
          title={t("before")}
          nameLabel={t("nameLabel")}
          nameError={t("nameError")}
          partLabel={t("partLabel")}
          scopesLabel={t("scopesLabel")}
          scopesError={t("scopesError")}
        />
      </GalleryGroup>
    </GallerySection>
  );
}
