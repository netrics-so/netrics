import type { Catalog, Locale } from "@netrics/domain";

import { galleryDe } from "@/messages/gallery/de";
import { galleryEn } from "@/messages/gallery/en";

import { WEB_CATALOGS, type WebMessages } from "./catalogs";

/**
 * The web catalogs with the gallery's strings: for the server (getT) and
 * /gallery's provider only. Every other page and every client module
 * gets WEB_CATALOGS, which leaves them out (the gallery's strings are
 * about a tenth of the catalog in each language).
 */
export const GALLERY_CATALOGS: Readonly<Record<Locale, Catalog<WebMessages>>> =
  {
    en: { ...WEB_CATALOGS.en, ...galleryEn },
    de: { ...WEB_CATALOGS.de, ...galleryDe },
  };
