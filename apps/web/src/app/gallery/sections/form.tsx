import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import {
  CheckboxRows,
  ChoiceStates,
  FieldStates,
  FormParts,
  GroupedChoices,
  LongText,
  PairingCodes,
  ReadOnlyStates,
  RemoteChoices,
  SearchableChoices,
  SecretStates,
  SourceForm,
  TimeZoneSelect,
} from "./form-examples";

/**
 * The form components in one section, as a create flyout would use them:
 * the same form empty and filled in side by side, then the field states,
 * the choice controls, the secret fields, the form parts, the pairing
 * code, checkbox rows, grouped options and a failed read, and long text
 * in a narrow box.
 */
export async function FormSection() {
  const t = await getT("gallery.form");
  return (
    <GallerySection name="form" heading={t("heading")}>
      <div className="grid min-w-0 gap-x-10 gap-y-8 compact:grid-cols-2">
        <GalleryGroup label={t("empty")}>
          <SourceForm filled={false} />
        </GalleryGroup>
        <GalleryGroup label={t("filled")}>
          <SourceForm filled />
        </GalleryGroup>
      </div>
      <GalleryGroup label={t("states")}>
        <FieldStates />
      </GalleryGroup>
      <GalleryGroup label={t("choices")}>
        <ChoiceStates />
      </GalleryGroup>
      <GalleryGroup label={t("secrets")}>
        <SecretStates />
      </GalleryGroup>
      <GalleryGroup label={t("parts")}>
        <FormParts />
      </GalleryGroup>
      <GalleryGroup label={t("readOnly")}>
        <ReadOnlyStates />
      </GalleryGroup>
      <GalleryGroup label={t("pairing")}>
        <PairingCodes />
      </GalleryGroup>
      <GalleryGroup label={t("checkboxRows")}>
        <CheckboxRows />
      </GalleryGroup>
      <GalleryGroup label={t("grouped.heading")}>
        <GroupedChoices />
      </GalleryGroup>
      <LongText />
    </GallerySection>
  );
}

/**
 * A Select with many options; the visual check opens it by keyboard and
 * snaps the popup over the section (room for it is reserved).
 */
export async function SelectOpenSection() {
  const t = await getT("gallery.form");
  return (
    <GallerySection name="select-open" heading={t("selectOpen")}>
      <div className="min-h-[26rem]">
        <TimeZoneSelect />
      </div>
    </GallerySection>
  );
}

/**
 * The searchable choices (Combobox); the visual check opens the dataset
 * picker, types a search and snaps the popup over the section.
 */
export async function ComboboxOpenSection() {
  const t = await getT("gallery.form");
  return (
    <GallerySection name="combobox-open" heading={t("comboboxOpen")}>
      <div className="min-h-[26rem]">
        <SearchableChoices />
      </div>
    </GallerySection>
  );
}

/**
 * The Combobox with a caller's search: 5,000 invented stores searched on
 * a pretend server, a page of 100 at a time; the visual check opens it,
 * types a search and snaps the popup over the section.
 */
export async function ComboboxAsyncOpenSection() {
  const t = await getT("gallery.form");
  return (
    <GallerySection name="combobox-async-open" heading={t("comboboxAsyncOpen")}>
      <div className="min-h-[40rem]">
        <RemoteChoices />
      </div>
    </GallerySection>
  );
}
