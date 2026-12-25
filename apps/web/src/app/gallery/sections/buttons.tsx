import { Button } from "@netrics/ui/components/button";
import Link from "next/link";

import { getT } from "@/lib/i18n/server";

import { ButtonStates } from "./buttons-examples";
import {
  GalleryGroup,
  GalleryNarrow,
  GalleryRow,
  GallerySection,
  GalleryState,
} from "../section";

/*
 * Button in every variant, size and state. data-force-focus draws the
 * focus ring without focus (gallery.css), so the snapshot shows it.
 * Disabled with a reason: a button, an icon button and a link that stay
 * focusable and show why on hover and keyboard focus.
 */
export async function ButtonsSection() {
  const t = await getT("gallery.buttons");
  const s = await getT("gallery.states");
  return (
    <GallerySection name="buttons" heading={t("heading")}>
      <GalleryGroup label={t("variants")}>
        <GalleryRow>
          <Button icon="plus">{t("primary")}</Button>
          <Button variant="secondary">{t("secondary")}</Button>
          <Button variant="ghost">{t("ghost")}</Button>
          <Button variant="ghost" tone="danger" icon="trash">
            {t("ghostDanger")}
          </Button>
          <Button variant="danger" icon="trash">
            {t("danger")}
          </Button>
        </GalleryRow>
      </GalleryGroup>
      <GalleryGroup label={t("small")}>
        <GalleryRow>
          <Button size="small" icon="plus">
            {t("primary")}
          </Button>
          <Button size="small" variant="secondary">
            {t("secondary")}
          </Button>
          <Button size="small" variant="ghost">
            {t("ghost")}
          </Button>
          <Button size="small" variant="ghost" tone="danger" icon="trash">
            {t("ghostDanger")}
          </Button>
          <Button size="small" variant="danger">
            {t("danger")}
          </Button>
        </GalleryRow>
      </GalleryGroup>
      <ButtonStates />
      <GalleryGroup label={t("link")}>
        <GalleryRow>
          <Button asChild variant="secondary" icon="external-link">
            <a href="#gallery-buttons-heading">{t("docs")}</a>
          </Button>
        </GalleryRow>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <GalleryState caption={s("disabled")}>
            <Button asChild variant="secondary" icon="external-link" disabled>
              <a href="#gallery-buttons-heading">{t("docs")}</a>
            </Button>
          </GalleryState>
          <GalleryState caption={s("loading")}>
            <Button asChild variant="secondary" loading>
              <a href="#gallery-buttons-heading">{t("docs")}</a>
            </Button>
          </GalleryState>
          {/* A next/link Link, disabled: the Button renders an inert span
              instead, so the Link (which needs its href) never renders. */}
          <GalleryState caption={s("disabled")}>
            <Button asChild icon="settings" disabled>
              <Link href="/gallery">{t("restricted")}</Link>
            </Button>
          </GalleryState>
        </div>
      </GalleryGroup>
      <GalleryNarrow label={s("narrow")}>
        <Button icon="plus">{t("long")}</Button>
        <Button variant="secondary" size="small" loading>
          {t("long")}
        </Button>
      </GalleryNarrow>
    </GallerySection>
  );
}
