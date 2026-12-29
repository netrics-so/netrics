import type { Metadata } from "next";
import type { ReactNode } from "react";

import { I18nProvider } from "@/lib/i18n/client";
import { GALLERY_CATALOGS } from "@/lib/i18n/gallery-catalogs";
import { getLocale, getT } from "@/lib/i18n/server";

import "./gallery.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("gallery");
  return { title: t("title"), robots: { index: false, follow: false } };
}

/**
 * The gallery's pages, under a provider with the gallery's strings: the
 * root layout's catalog leaves them out (lib/i18n/gallery-catalogs.ts).
 */
export default async function GalleryLayout({
  children,
}: {
  children: ReactNode;
}) {
  const locale = await getLocale();
  return (
    <I18nProvider locale={locale} messages={GALLERY_CATALOGS[locale]}>
      <div
        data-gallery
        className="min-h-dvh bg-background font-sans text-sm text-ink antialiased"
      >
        {children}
      </div>
    </I18nProvider>
  );
}
