import { Button } from "@netrics/ui/components/button";
import { IconButton } from "@netrics/ui/components/icon-button";
import Link from "next/link";

import { getT } from "@/lib/i18n/server";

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
          <Button size="small" variant="danger">
            {t("danger")}
          </Button>
        </GalleryRow>
      </GalleryGroup>
      <GalleryGroup label={t("states")}>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <GalleryState caption={s("focused")}>
            <Button data-force-focus>{t("save")}</Button>
          </GalleryState>
          <GalleryState caption={s("focused")}>
            <Button variant="secondary" data-force-focus>
              {t("secondary")}
            </Button>
          </GalleryState>
          <GalleryState caption={s("disabled")}>
            <Button disabled>{t("save")}</Button>
          </GalleryState>
          <GalleryState caption={s("disabled")}>
            <Button variant="secondary" disabled>
              {t("secondary")}
            </Button>
          </GalleryState>
          <GalleryState caption={s("loading")}>
            <Button loading>{t("save")}</Button>
          </GalleryState>
          <GalleryState caption={s("loading")}>
            <Button variant="secondary" size="small" loading>
              {t("save")}
            </Button>
          </GalleryState>
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("disabledReason")}>
        <div
          className="flex flex-wrap items-start gap-x-4 gap-y-3"
          data-testid="gallery-disabled-reason"
        >
          <GalleryState caption={s("disabledReason")}>
            <Button
              variant="danger"
              icon="trash"
              disabled
              disabledReason={t("ownersOnly")}
              data-testid="gallery-disabled-reason-button"
            >
              {t("danger")}
            </Button>
          </GalleryState>
          <GalleryState caption={s("disabledReason")}>
            <IconButton
              icon="trash"
              label={t("danger")}
              disabled
              disabledReason={t("ownersOnly")}
            />
          </GalleryState>
          <GalleryState caption={s("disabledReason")}>
            <Button
              asChild
              variant="secondary"
              icon="settings"
              disabled
              disabledReason={t("adminsOnly")}
            >
              <Link href="/gallery">{t("restricted")}</Link>
            </Button>
          </GalleryState>
        </div>
      </GalleryGroup>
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
