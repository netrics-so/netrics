import { Spinner } from "@netrics/ui/components/spinner";

import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";

/** The spinner, with its label for screen readers. */
export async function SpinnerSection() {
  const t = await getT("gallery.spinner");
  return (
    <GallerySection name="spinner" heading={t("heading")}>
      <Spinner label={t("label")} />
    </GallerySection>
  );
}
